/**
 * OCR scanned customs declaration PDFs
 * Uses pdfjs-dist to render pages → png, then tesseract.js for Chinese OCR
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const PDF_DIR = 'c:/Users/win10/Desktop/报关单据1';
const OUTPUT_DIR = path.join(PDF_DIR, 'ocr_results');

if (!fs.existsSync(OUTPUT_DIR)) fs.mkdirSync(OUTPUT_DIR);

// Use real python for PDF→image conversion since PyMuPDF works
const PYTHON = 'C:/Users/win10/AppData/Local/Programs/Python/Python38/python.exe';

const pdfFiles = fs.readdirSync(PDF_DIR)
  .filter(f => f.endsWith('.pdf'))
  .sort();

console.log(`Found ${pdfFiles.length} PDF files\n`);

// Step 1: Convert PDFs to images using Python + PyMuPDF (already proven working)
console.log('=== Step 1: Convert PDFs to images ===');
const convertScript = `
import fitz, os, sys

pdf_dir = r'${PDF_DIR}'
pdf_files = sorted([f for f in os.listdir(pdf_dir) if f.endswith('.pdf')])

for pdf_file in pdf_files:
    pdf_path = os.path.join(pdf_dir, pdf_file)
    doc = fitz.open(pdf_path)
    for page_num in range(len(doc)):
        page = doc[page_num]
        mat = fitz.Matrix(200/72, 200/72)
        pix = page.get_pixmap(matrix=mat)
        img_path = os.path.join(pdf_dir, f'{pdf_file}_p{page_num}.png')
        pix.save(img_path)
        print(f'OK: {pdf_file} page {page_num+1} -> {img_path}')
    doc.close()
print('DONE')
`;

fs.writeFileSync(path.join(PDF_DIR, '_convert.py'), convertScript);
execSync(`"${PYTHON}" "${path.join(PDF_DIR, '_convert.py')}"`, { stdio: 'inherit' });

// Step 2: OCR each image with tesseract.js
console.log('\n=== Step 2: OCR with Tesseract.js (Chinese) ===');

async function ocrImages() {
  const Tesseract = require('tesseract.js');

  const imageFiles = fs.readdirSync(PDF_DIR)
    .filter(f => f.match(/\.pdf_p\d+\.png$/))
    .sort();

  console.log(`Found ${imageFiles.length} images to OCR\n`);

  const results = {};

  for (const imgFile of imageFiles) {
    const imgPath = path.join(PDF_DIR, imgFile);
    const pdfName = imgFile.replace(/_p\d+\.png$/, '.pdf');
    const pageMatch = imgFile.match(/_p(\d+)\.png$/);
    const pageNum = pageMatch ? parseInt(pageMatch[1]) + 1 : 1;

    console.log(`OCR: ${imgFile} ...`);

    try {
      const { data } = await Tesseract.recognize(imgPath, 'chi_sim+eng', {
        logger: m => {
          if (m.status === 'recognizing text') {
            process.stdout.write(`  progress: ${Math.round(m.progress * 100)}%\r`);
          }
        }
      });

      const text = data.text.trim();
      console.log(`  -> ${text.length} chars extracted`);

      if (!results[pdfName]) results[pdfName] = [];
      results[pdfName].push(`--- 第 ${pageNum} 页 ---\n${text}`);

    } catch (err) {
      console.error(`  ERROR: ${err.message}`);
    }
  }

  // Step 3: Save OCR results
  console.log('\n=== Step 3: Save results ===');
  for (const [pdfName, pages] of Object.entries(results)) {
    const txtPath = path.join(OUTPUT_DIR, pdfName.replace('.pdf', '.txt'));
    const fullText = pages.join('\n\n');
    fs.writeFileSync(txtPath, fullText, 'utf-8');
    console.log(`Saved: ${txtPath} (${fullText.length} chars)`);
  }

  // Also print all results
  console.log('\n\n=== OCR RESULTS ===\n');
  for (const [pdfName, pages] of Object.entries(results)) {
    console.log(`\n${'='.repeat(60)}`);
    console.log(`FILE: ${pdfName}`);
    console.log('='.repeat(60));
    console.log(pages.join('\n\n'));
  }

  // Cleanup images
  console.log('\n=== Cleanup ===');
  for (const imgFile of imageFiles) {
    fs.unlinkSync(path.join(PDF_DIR, imgFile));
    console.log(`Deleted: ${imgFile}`);
  }
}

ocrImages().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
