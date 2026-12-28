// يجمع محرك العرض (pdf.js + engine/reader.html) ودليل القارئ في ملفات TypeScript واحدة تعمل بدون إنترنت
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const dir = path.join(__dirname, '..', 'engine'), out = path.join(__dirname, '..', 'src');
const read = f => fs.readFileSync(path.join(dir, f), 'utf8');
const safe = s => s.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
// حروف عربية مدمجة في شكل واحد («في»، «بر»، «لى») تصل بترتيبها المنطقي بينما باقي السطر بترتيب العرض،
// فيعكسها pdf.js مع السطر وتظهر «يف» و«رب». نعكسها قبل ذلك حتى يصح البحث والنسخ والنطق والترجمة.
const worker = (() => {
  const from = 'const d=s.unicode;saveLastChar(d)&&u.str.push(" ");u.str.push(d)';
  const src = read('pdf.worker.min.js');
  if (src.split(from).length !== 2) throw new Error('pdf.js worker changed: ligature fix not applied');
  return src.replace(from, () => 'let d=s.unicode;d.length>1&&/[\\u0600-\\u06ff\\ufb50-\\ufeff]/.test(d)&&(d=[...d].reverse().join(""));saveLastChar(d)&&u.str.push(" ");u.str.push(d)');
})();
const html = read('reader.html')
  .replace('/*PDFJS*/', () => safe(read('pdf.min.js')))
  .replace('/*PDFLIB*/', () => safe(read('pdf-lib.min.js')))
  .replace('"WORKER"', () => safe(JSON.stringify(worker)));
const ascii = JSON.stringify(html).replace(/[\u007f-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
const v = crypto.createHash('md5').update(html).digest('hex').slice(0, 8);
fs.writeFileSync(path.join(out, 'engine.generated.ts'), `// مولّد من scripts/build-engine.js\nexport const ENGINE_VERSION = '${v}';\nexport const ENGINE_HTML = ${ascii};\n`);
fs.writeFileSync(path.join(out, 'guide.generated.ts'), `// مولّد من engine/guide.pdf\nexport const GUIDE_BASE64 = '${fs.readFileSync(path.join(dir, 'guide.pdf')).toString('base64')}';\n`);
console.log('engine', v, Math.round(ascii.length / 1024) + ' KB');
