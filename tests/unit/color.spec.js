import PDFDocument from '../../lib/document';
import { logData } from './helpers';

describe('color', function () {
  test('normalize', function () {
    const doc = new PDFDocument();

    expect(doc._normalizeColor('#FFF')).toEqual([1, 1, 1]);
    expect(doc._normalizeColor('#FFFFFF')).toEqual([1, 1, 1]);
    expect(doc._normalizeColor('#000')).toEqual([0, 0, 0]);
    expect(doc._normalizeColor('#000000')).toEqual([0, 0, 0]);
    expect(doc._normalizeColor('#6F6FEF')).toEqual([
      0.43529411764705883, 0.43529411764705883, 0.9372549019607843,
    ]);

    expect(doc._normalizeColor([255, 255, 255])).toEqual([1, 1, 1]);
    expect(doc._normalizeColor([255, 255, 255, 255])).toEqual([
      2.55, 2.55, 2.55, 2.55,
    ]);
    expect(doc._normalizeColor([0, 0, 0])).toEqual([0, 0, 0]);
    expect(doc._normalizeColor([0, 0, 0, 0])).toEqual([0, 0, 0, 0]);
    expect(doc._normalizeColor([128, 10, 18])).toEqual([
      0.5019607843137255, 0.0392156862745098, 0.07058823529411765,
    ]);
    expect(doc._normalizeColor([128, 10, 18, 100])).toEqual([
      1.28, 0.1, 0.18, 1,
    ]);
  });

  test('normalize named color case-insensitively', function () {
    const doc = new PDFDocument();

    expect(doc._normalizeColor('red')).toEqual([1, 0, 0]);
    expect(doc._normalizeColor('Red')).toEqual([1, 0, 0]);
    expect(doc._normalizeColor('RED')).toEqual([1, 0, 0]);
  });

  test('normalize with spot color', function () {
    const doc = new PDFDocument();
    doc.addSpotColor('PANTONE 123 C', 0.1, 0.2, 0.3, 0.4);

    const color = doc._normalizeColor('PANTONE 123 C');
    expect(color.id).toEqual('CS0');
    expect(color.values).toEqual([0.1, 0.2, 0.3, 0.4]);
  });

  test('normalize a spot color to its alternate without changing the spot color', function () {
    const doc = new PDFDocument();
    doc.addSpotColor('PANTONE185C', 0, 100, 78, 9);
    const spotColor = doc.spotColors.PANTONE185C;
    Object.freeze(spotColor.values);

    const alternate = doc._normalizeColor('PANTONE185C', false);
    expect(Array.isArray(alternate)).toBe(true);
    expect(alternate).toEqual([0, 1, 0.78, 0.09]);
    expect(doc._normalizeColor('PANTONE185C')).toBe(spotColor);
    expect(spotColor.values).toEqual([0, 100, 78, 9]);
  });

  test.each([
    ['RED', [1, 0, 0]],
    ['#00f', [0, 0, 1]],
    ['#00ff00', [0, 1, 0]],
    [Object.freeze([255, 0, 255]), [1, 0, 1]],
    [Object.freeze([0, 100, 100, 0]), [0, 1, 1, 0]],
    [undefined, null],
    [null, null],
    ['not-a-color', null],
  ])('normalize %j with spot colors disabled', (color, expected) => {
    const doc = new PDFDocument();

    expect(doc._normalizeColor(color, false)).toEqual(expected);
  });

  test('spot color', function () {
    const doc = new PDFDocument();
    const data = logData(doc);
    doc.addSpotColor('PANTONE185C', 0, 100, 78, 9);
    doc.fillColor('PANTONE185C').text('This text uses spot color!');
    doc.end();

    expect(data).toContainChunk([
      `6 0 obj`,
      '<<\n' +
        '/ProcSet [/PDF /Text /ImageB /ImageC /ImageI]\n' +
        '/ColorSpace <<\n' +
        '/CS0 8 0 R\n' +
        '>>\n' +
        '/Font <<\n' +
        '/F1 9 0 R\n' +
        '>>\n' +
        '>>',
    ]);
  });

  test('spot color escapes color name in Separation color space', function () {
    const doc = new PDFDocument();
    const data = logData(doc);
    doc.addSpotColor('PANTONE 295 C', 100, 53, 0, 67);
    doc.fillColor('PANTONE 295 C').text('This text uses spaced spot color!');
    doc.end();

    expect(data).toContainChunk([
      `8 0 obj`,
      '[/Separation /PANTONE#20295#20C /DeviceCMYK <<\n' +
        '/Range [0 1 0 1 0 1 0 1]\n' +
        '/C0 [0 0 0 0]\n' +
        '/C1 [1 0.53 0 0.67]\n' +
        '/FunctionType 2\n' +
        '/Domain [0 1]\n' +
        '/N 1\n' +
        '>>]',
    ]);
  });
});

describe('fill color of a page', () => {
  let doc;

  // the colors set while the callback draws
  const colorsOf = (draw) => {
    const colors = [];
    const addContent = doc.addContent;
    doc.addContent = function (data) {
      if (/ scn$/i.test(data)) colors.push(data);
      return addContent.call(this, data);
    };
    draw();
    doc.addContent = addContent;
    return colors;
  };

  beforeEach(() => {
    doc = new PDFDocument({ bufferPages: true });
  });

  test.each(['underline', 'strike'])(
    '%s is black when only a stroke color was set',
    (decoration) => {
      doc.strokeColor('red');
      const colors = colorsOf(() => doc.text('text', { [decoration]: true }));
      expect(colors).toEqual(['0 0 0 SCN']);
    },
  );

  test('underline does not take the color of the previous page', () => {
    doc.fillColor('red').addPage();
    const colors = colorsOf(() => doc.text('text', { underline: true }));
    expect(colors).toEqual(['0 0 0 SCN']);
  });

  test('wrapped text does not take the color of an earlier page', () => {
    doc.fillColor('red').addPage();
    const colors = colorsOf(() => doc.text('one\ntwo', 72, 700));
    expect(doc.bufferedPageRange().count).toBe(3);
    expect(colors).toEqual([]);
  });

  test.each([
    ['blue', '0 0 1 scn'],
    [null, '0 0 0 scn'],
  ])('text in %s keeps it when a listener sets another', (color, expected) => {
    if (color) doc.fillColor(color);
    doc.on('pageAdded', () => doc.fillColor('red'));
    const colors = colorsOf(() => doc.text('one\ntwo', 72, 700));
    expect(colors).toEqual(['1 0 0 scn', expected]);
  });

  test('switchToPage() goes back to the color of that page', () => {
    doc.fillColor('red').addPage().fillColor('blue').switchToPage(0);
    let colors = colorsOf(() => doc.text('text', { underline: true }));
    expect(colors).toEqual(['1 0 0 SCN']);
    doc.switchToPage(1);
    colors = colorsOf(() => doc.text('text', { underline: true }));
    expect(colors).toEqual(['0 0 1 SCN']);
  });
});
