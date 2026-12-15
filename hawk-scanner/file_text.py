"""Text extraction for file-based sources (Google Drive, OneDrive).

Replaces hawk_scanner's file parsing with a small, dependency-light module:
  - plain text / code / config files       decoded as UTF-8
  - PDF                                     pypdf (maintained PyPDF2 successor)
  - Office Open XML (.docx, .xlsx, .pptx)   read from the zip's XML parts
  - .zip archives                           entries extracted one level deep

Office XML is never handed to an XML parser: text is pulled out with
regular expressions, so entity-expansion attacks (billion laughs) don't
apply. Archives and outputs are size-capped against zip bombs.
Images and video are not supported (hawk_scanner's OCR needed tesseract,
which was never installed in the image).
"""
import html
import io
import os
import re
import zipfile

TEXT_EXTENSIONS = {
    '.txt', '.log', '.csv', '.tsv', '.json', '.xml', '.yaml', '.yml', '.conf', '.cfg',
    '.ini', '.env', '.md', '.sql', '.py', '.js', '.ts', '.html', '.htm', '.sh', '.bash',
    '.tf', '.properties', '.toml', '.rtf', '.eml', '.pem', '.key',
}
OOXML_EXTENSIONS = {'.docx', '.xlsx', '.pptx'}

MAX_TEXT_CHARS = 5_000_000          # per file, after extraction
MAX_ARCHIVE_ENTRIES = 200
MAX_ARCHIVE_TOTAL = 50 * 1024 * 1024  # uncompressed bytes read from one archive
MAX_ENTRY_SIZE = 10 * 1024 * 1024
MAX_PDF_PAGES = 500


def is_supported(name):
    ext = os.path.splitext(name)[1].lower()
    return ext in TEXT_EXTENSIONS or ext in OOXML_EXTENSIONS or ext in ('.pdf', '.zip') or not ext


def extract_text(data, name, depth=0):
    """Text content of a file, or None if the type isn't supported or it
    can't be read. `name` (file name) selects the parser."""
    ext = os.path.splitext(name)[1].lower()
    try:
        if ext in TEXT_EXTENSIONS or not ext:
            text = _decode(data)
        elif ext == '.pdf':
            text = _pdf_text(data)
        elif ext in OOXML_EXTENSIONS:
            text = _ooxml_text(data, ext)
        elif ext == '.zip' and depth == 0:
            text = _zip_text(data)
        else:
            return None
    except (zipfile.BadZipFile, ValueError, KeyError, OSError, RecursionError):
        return None
    except Exception:  # parser bugs on malformed files must not kill the scan
        return None
    return text[:MAX_TEXT_CHARS] if text is not None else None


def _decode(data):
    if b'\x00' in data[:8192]:  # binary file with a text-like name
        return None
    return data.decode('utf-8', errors='replace')


def _pdf_text(data):
    from pypdf import PdfReader
    reader = PdfReader(io.BytesIO(data))
    parts = []
    for page in reader.pages[:MAX_PDF_PAGES]:
        try:
            parts.append(page.extract_text() or '')
        except Exception:
            continue
    return '\n'.join(parts)


_TAG = re.compile(r'<[^>]+>')


def _xml_text(fragment):
    return html.unescape(_TAG.sub('', fragment))


def _paragraphs(xml, para_tag, text_tag):
    """Join the text runs of each paragraph (a value split across runs,
    e.g. '536-90-' + '4399', stays contiguous) and paragraphs by newlines."""
    out = []
    for para in re.findall(rf'<{para_tag}[ >].*?</{para_tag}>', xml, re.S):
        out.append(''.join(_xml_text(t) for t in re.findall(
            rf'<{text_tag}(?: [^>]*)?>(.*?)</{text_tag}>', para, re.S)))
    return '\n'.join(out)


def _read_member(zf, info, budget):
    if info.file_size > MAX_ENTRY_SIZE or info.file_size > budget[0]:
        raise ValueError('archive member too large')
    budget[0] -= info.file_size
    with zf.open(info) as f:
        return f.read(MAX_ENTRY_SIZE + 1)[:MAX_ENTRY_SIZE]


def _ooxml_text(data, ext):
    budget = [MAX_ARCHIVE_TOTAL]
    with zipfile.ZipFile(io.BytesIO(data)) as zf:
        infos = sorted(zf.infolist(), key=lambda i: i.filename)
        if ext == '.docx':
            parts = [i for i in infos if re.match(r'word/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$', i.filename)]
            return '\n'.join(_paragraphs(_read_member(zf, i, budget).decode('utf-8', 'replace'), 'w:p', 'w:t')
                             for i in parts)
        if ext == '.pptx':
            parts = [i for i in infos if re.match(r'ppt/(slides/slide|notesSlides/notesSlide)\d+\.xml$', i.filename)]
            return '\n'.join(_paragraphs(_read_member(zf, i, budget).decode('utf-8', 'replace'), 'a:p', 'a:t')
                             for i in parts)
        # .xlsx: shared strings + inline strings + literal cell values
        lines = []
        for i in infos:
            if i.filename == 'xl/sharedStrings.xml':
                xml = _read_member(zf, i, budget).decode('utf-8', 'replace')
                lines += [_xml_text(si) for si in re.findall(r'<si>(.*?)</si>', xml, re.S)]
            elif re.match(r'xl/worksheets/sheet\d+\.xml$', i.filename):
                xml = _read_member(zf, i, budget).decode('utf-8', 'replace')
                for attrs, body in re.findall(r'<c( [^>]*)?>(.*?)</c>', xml, re.S):
                    if 't="s"' in (attrs or ''):
                        continue  # index into sharedStrings, already included
                    inline = re.findall(r'<is>(.*?)</is>', body, re.S)
                    value = re.findall(r'<v>(.*?)</v>', body, re.S)
                    lines += [_xml_text(x) for x in inline or value]
        return '\n'.join(lines)


def _zip_text(data):
    budget = [MAX_ARCHIVE_TOTAL]
    parts = []
    with zipfile.ZipFile(io.BytesIO(data)) as zf:
        for info in zf.infolist()[:MAX_ARCHIVE_ENTRIES]:
            if info.is_dir() or not is_supported(info.filename):
                continue
            try:
                member = _read_member(zf, info, budget)
            except ValueError:
                break  # budget exhausted: stop, keep what was read
            text = extract_text(member, info.filename, depth=1)
            if text:
                parts.append(f'--- {info.filename} ---\n{text}')
    return '\n'.join(parts)
