"""Reproduce the checked-in transcription from the supplied IvK.zip."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import unicodedata
from xml.etree import ElementTree as ET
from zipfile import ZipFile

PREFIXES = {
    "timeline": "Хронология",
    "resolutions": "Ключевые",
    "international-law": "Анализ",
    "organizations": "Сравнительная",
    "consequences": "Сбор",
    "glossary": "Словарь",
    "sources": "Список",
}
W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
ALLOWED_BLOCKS = {W + name for name in ("p", "tbl", "sectPr")}
UNSUPPORTED = {
    W + name for name in (
        "hyperlink", "drawing", "pict", "object", "fldSimple", "instrText",
        "footnoteReference", "endnoteReference", "commentReference", "sdt",
        "numPr", "gridSpan", "vMerge", "hMerge", "ins", "del",
    )
}


def paragraph(element):
    pieces = []
    for node in element.iter():
        if node.tag == W + "t":
            pieces.append(node.text or "")
        if node.tag in (W + "tab", W + "br", W + "cr"):
            pieces.append(" ")
        if node.tag == W + "noBreakHyphen":
            pieces.append("‑")
        if node.tag == W + "softHyphen":
            pieces.append("\u00ad")
    return " ".join("".join(pieces).split())


def blocks(source):
    with ZipFile(source) as archive:
        body = ET.fromstring(archive.read("word/document.xml")).find(W + "body")
        unsupported = {node.tag for node in body.iter()} & UNSUPPORTED
        attachments = [
            name for name in archive.namelist()
            if name.startswith(("word/header", "word/footer", "word/media/",
                                "word/footnotes", "word/endnotes", "word/comments"))
        ]
        if unsupported or attachments:
            raise ValueError(f"{source.name}: inspect {unsupported} {attachments}")
    for index, element in enumerate(body):
        if element.tag not in ALLOWED_BLOCKS:
            raise ValueError(f"{source.name}: unexpected block {element.tag}")
        if element.tag == W + "p" and (value := paragraph(element)):
            yield {"i": index, "text": value}
        if element.tag == W + "tbl":
            yield {
                "i": index,
                "rows": [
                    [
                        [value for p in cell.findall(W + "p") if (value := paragraph(p))]
                        for cell in row.findall(W + "tc")
                    ]
                    for row in element.findall(W + "tr")
                ],
            }


def revise_consequences(items):
    """Apply the editorial change while preserving the original paragraph IDs."""
    if (items[3] != {"i": 3, "text": "1. Человеческие потери"} or
            items[11]["i"] != 11 or
            items[53] != {"i": 53, "text": "5. Количественные оценки человеческих потерь"}):
        raise ValueError("Check section boundaries in the revised consequences document")
    first = {**items[53], "text": "1." + items[53]["text"][2:]}
    return items[:3] + [first] + items[54:] + items[11:53]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    destination = Path(__file__).resolve().parents[1] / "src" / "content"

    with TemporaryDirectory(prefix="ivk-import-") as workdir, ZipFile(args.archive, metadata_encoding="utf-8") as archive:
        root = Path(workdir)
        originals = {}
        entries = [
            name for name in archive.namelist()
            if name.startswith("IvK/") and name.endswith(".doc")
        ]
        if len(entries) != len(PREFIXES):
            raise ValueError(f"Expected {len(PREFIXES)} Word documents, got {len(entries)}")
        for slug, prefix in PREFIXES.items():
            entry, = [name for name in entries if Path(name).name.startswith(prefix)]
            source = root / f"{slug}.doc"
            original = archive.read(entry)
            source.write_bytes(original)
            originals[slug] = {
                "file": unicodedata.normalize("NFC", Path(entry).name),
                "sha256": hashlib.sha256(original).hexdigest(),
            }
        subprocess.run(
            ["soffice", f"-env:UserInstallation={root.as_uri()}/profile", "--headless",
             "--convert-to", "docx", "--outdir", workdir, *map(str, root.glob("*.doc"))],
            check=True,
        )
        for slug, metadata in originals.items():
            metadata["blocks"] = list(blocks(root / f"{slug}.docx"))
            if slug == "consequences":
                metadata["blocks"] = revise_consequences(metadata["blocks"])
            content = json.dumps(metadata, ensure_ascii=False, indent=2) + "\n"
            target = destination / f"{slug}.json"
            if args.check:
                if target.read_text(encoding="utf-8") != content:
                    raise SystemExit(f"Transcription differs: {target.name}")
            else:
                target.write_text(content, encoding="utf-8")
            print(f"{slug}: {len(metadata['blocks'])} blocks, {metadata['sha256'][:12]}")


if __name__ == "__main__":
    main()
