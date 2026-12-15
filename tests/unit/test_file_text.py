"""Text extraction for Drive/OneDrive files (replaces hawk_scanner's parsers)."""
import io
import zipfile

import pytest

import file_text

pytestmark = pytest.mark.unit

SSN = "536-90-4399"


def _zip(members):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for name, data in members.items():
            zf.writestr(name, data)
    return buf.getvalue()


def _docx(body_xml):
    return _zip({"[Content_Types].xml": "<Types/>",
                 "word/document.xml": f'<w:document xmlns:w="x"><w:body>{body_xml}</w:body></w:document>'})


def test_plain_text_and_binary_guard():
    assert file_text.extract_text(f"ssn {SSN}".encode(), "notes.txt") == f"ssn {SSN}"
    assert file_text.extract_text(b"key=value", "Dockerfile") == "key=value"   # no extension
    assert file_text.extract_text(b"\x00\x01\x02 binary", "data.csv") is None    # binary with text name
    assert file_text.extract_text(b"\x89PNG...", "photo.png") is None            # unsupported type


def test_pdf():
    reportlab = pytest.importorskip("reportlab.pdfgen.canvas")
    buf = io.BytesIO()
    c = reportlab.Canvas(buf)
    c.drawString(72, 720, f"Employee SSN {SSN}")
    c.showPage()
    c.drawString(72, 720, "card 4532015112830366")
    c.save()
    text = file_text.extract_text(buf.getvalue(), "report.PDF")
    assert SSN in text and "4532015112830366" in text
    assert file_text.extract_text(b"%PDF-1.4 garbage", "broken.pdf") in (None, "")


def test_docx_joins_runs_split_mid_value():
    body = ('<w:p><w:r><w:t>SSN </w:t></w:r><w:r><w:t>536-90-</w:t></w:r>'
            '<w:r><w:t xml:space="preserve">4399</w:t></w:r></w:p>'
            '<w:p><w:pPr/><w:r><w:t>mail jane&amp;co@example.com</w:t></w:r><w:r><w:tab/></w:r></w:p>')
    text = file_text.extract_text(_docx(body), "contract.docx")
    assert f"SSN {SSN}" in text
    assert "jane&co@example.com" in text


def test_xlsx_shared_inline_and_literal_cells():
    data = _zip({
        "xl/sharedStrings.xml": f"<sst><si><t>{SSN}</t></si><si><r><t>jane</t></r><r><t>@example.com</t></r></si></sst>",
        "xl/worksheets/sheet1.xml": '<worksheet><sheetData><row>'
                                    '<c r="A1" t="s"><v>0</v></c>'
                                    '<c r="B1" t="inlineStr"><is><t>AKIAIOSFODNN7EXAMPLE</t></is></c>'
                                    '<c r="C1"><v>4532015112830366</v></c>'
                                    '</row></sheetData></worksheet>'})
    lines = file_text.extract_text(data, "payroll.xlsx").splitlines()
    assert SSN in lines and "jane@example.com" in lines
    assert "AKIAIOSFODNN7EXAMPLE" in lines and "4532015112830366" in lines
    assert "0" not in lines  # shared-string index isn't reported as a value


def test_pptx_slides_and_notes():
    data = _zip({"ppt/slides/slide1.xml": f"<p:sld><a:p><a:r><a:t>Q3 {SSN}</a:t></a:r></a:p></p:sld>",
                 "ppt/notesSlides/notesSlide1.xml": "<p:notes><a:p><a:r><a:t>pwd=Hunter22!</a:t></a:r></a:p></p:notes>"})
    text = file_text.extract_text(data, "deck.pptx")
    assert f"Q3 {SSN}" in text and "pwd=Hunter22!" in text


def test_no_xml_entity_expansion():
    bomb = ('<!DOCTYPE x [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;">]>'
            '<w:p><w:r><w:t>&b;&b;&b;</w:t></w:r></w:p>')
    text = file_text.extract_text(_docx(bomb), "evil.docx")
    assert "aaaaaaaaaa" not in text  # entities are never expanded


def test_zip_one_level_deep_and_size_capped(monkeypatch):
    inner = _zip({"deep.txt": f"inner {SSN}"})
    data = _zip({"a/notes.txt": f"ssn {SSN}", "b/sheet.docx": _docx(f"<w:p><w:r><w:t>{SSN}</w:t></w:r></w:p>"),
                 "nested.zip": inner, "img.png": b"\x89PNG"})
    text = file_text.extract_text(data, "backup.zip")
    assert "--- a/notes.txt ---" in text and "--- b/sheet.docx ---" in text
    assert "deep.txt" not in text  # archives inside archives are not opened
    monkeypatch.setattr(file_text, "MAX_ARCHIVE_TOTAL", 10)
    assert file_text.extract_text(_zip({"big.txt": "x" * 1000}), "bomb.zip") == ""


def test_corrupt_files_return_none():
    assert file_text.extract_text(b"not a zip", "x.docx") is None
    assert file_text.extract_text(b"not a zip", "x.zip") is None
