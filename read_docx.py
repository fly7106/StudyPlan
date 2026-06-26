from docx import Document
import sys

doc = Document(sys.argv[1])
for i, para in enumerate(doc.paragraphs):
    text = para.text.strip()
    if text:
        print(f'{i}: [{para.style.name}] {text[:150]}')
