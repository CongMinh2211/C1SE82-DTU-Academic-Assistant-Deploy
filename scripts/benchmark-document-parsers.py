"""Compare isolated parser installations with the application's extraction methods."""
import argparse
import json
import os
import re
import subprocess
import sys
import time
import unicodedata
from pathlib import Path


def metadata(node):
    if isinstance(node, list):
        for child in node:
            yield from metadata(child)
    elif isinstance(node, dict):
        if node.get("page_no") is not None:
            yield node["page_no"]
        for key, child in node.items():
            if key != "page_no":
                yield from metadata(child)


def worker(parser, source):
    start, cpu = time.perf_counter(), time.process_time()
    pages = []
    if parser == "markitdown":
        from markitdown import MarkItDown
        text = MarkItDown(enable_plugins=False).convert(source).markdown
    elif parser == "pymupdf4llm":
        import pymupdf4llm
        blocks = pymupdf4llm.to_markdown(source, page_chunks=True, show_progress=False)
        pages = [block["metadata"]["page"] for block in blocks]
        text = "\n".join(block["text"] for block in blocks)
    else:
        if parser == "docling":
            from docling.datamodel.base_models import InputFormat
            from docling.datamodel.pipeline_options import PdfPipelineOptions
            from docling.document_converter import DocumentConverter, PdfFormatOption
            converter = DocumentConverter(format_options={
                InputFormat.PDF: PdfFormatOption(pipeline_options=PdfPipelineOptions(do_ocr=False))
            })
        else:
            from docling_rs import DocumentConverter
            converter = DocumentConverter()
        document = converter.convert(source).document
        text = document.export_to_markdown()
        pages = sorted(set(metadata(document.export_to_dict())), key=str)
    print(json.dumps({
        "ms": round((time.perf_counter() - start) * 1000), "cpuMs": round((time.process_time() - cpu) * 1000),
        "text": text, "pages": pages,
    }, ensure_ascii=True))


def benchmark(command, timeout):
    import psutil

    before = time.perf_counter()
    peak = 0
    with subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                          encoding="utf-8", errors="replace", env={**os.environ, "PYTHONIOENCODING": "utf-8"}) as proc:
        child = psutil.Process(proc.pid)
        while True:
            try:
                tree = [child, *child.children(recursive=True)]
                snapshots = [p.memory_info() for p in tree if p.is_running()]
                peak = max(peak, sum(item.rss for item in snapshots), getattr(snapshots[0], "peak_wset", 0) if snapshots else 0)
            except psutil.Error:
                pass
            try:
                out, err = proc.communicate(timeout=0.05)
                break
            except subprocess.TimeoutExpired:
                if time.perf_counter() - before >= timeout:
                    for descendant in reversed(child.children(recursive=True)):
                        try:
                            descendant.kill()
                        except psutil.Error:
                            pass
                    proc.kill()
                    proc.communicate()
                    return {"status": "timeout", "wallMs": round((time.perf_counter() - before) * 1000), "peakMiB": round(peak / 2**20)}
    try:
        data = json.loads(out.splitlines()[-1])
    except (ValueError, IndexError):
        return {"status": "failed", "detail": err.splitlines()[-1:] or out.splitlines()[-1:]}
    return {"status": "ok", **data, "wallMs": round((time.perf_counter() - before) * 1000), "peakMiB": round(peak / 2**20)}


def assess(data, probes):
    if data["status"] != "ok":
        return data
    text = data.pop("text")
    key = lambda value: re.sub(r"[^a-z0-9]+", "", unicodedata.normalize("NFKD", value.casefold().replace("đ", "d")))
    normalized = key(text)
    return {**data, "characters": len(text),
            "probesFound": [probe for probe in probes if key(probe) in normalized],
            "probesTotal": len(probes), "markdownRows": len(re.findall(r"(?m)^\s*\|.*\|\s*$", text)),
            "excelRowLocators": len(re.findall(r"(?m)^\[Sheet .*? \| Hàng \d+\]", text))}


def main():
    if len(sys.argv) == 4 and sys.argv[1] == "--worker":
        return worker(*sys.argv[2:])
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pdf", type=Path, action="append", required=True)
    parser.add_argument("--xlsx", type=Path, required=True)
    parser.add_argument("--docx", type=Path, required=True)
    parser.add_argument("--docling-python", type=Path)
    parser.add_argument("--rust-python", type=Path)
    parser.add_argument("--timeout", type=int, default=90)
    parser.add_argument("--out", type=Path)
    parser.add_argument("--only", choices=["dtu", "markitdown", "pymupdf4llm", "docling", "docling-rs"])
    args = parser.parse_args()
    results = []
    for file in [*args.pdf, args.xlsx, args.docx]:
        commands = {"dtu": ["node", "--import", "tsx", "scripts/benchmark-document-baseline.mjs", str(file)]}
        enabled = {"markitdown": sys.executable}
        if file.suffix.lower() == ".pdf":
            enabled["pymupdf4llm"] = sys.executable
        if args.docling_python:
            enabled["docling"] = str(args.docling_python)
        if args.rust_python:
            enabled["docling-rs"] = str(args.rust_python)
        for name, path in enabled.items():
            commands[name] = [path, __file__, "--worker", name, str(file)]
        baseline = {
            "dang-ky-hoc-phan-hk1-nh-2026-2027.pdf": ["Đăng ký học phần", "20 sinh viên", "ngành đặc thù"],
            "hoc_phi_k29.pdf": ["Học phí", "K29", "2026-2027", "Hệ thống thông tin quản lý"],
        }
        probes = baseline.get(file.name, ["CMU-SE 403", "22/12/2026", "QIS"] if file.suffix.lower() == ".xlsx" else ["DTU Academic Assistant", "Test Plan"])
        for name, command in commands.items():
            if args.only and args.only != name:
                continue
            result = {"file": file.name, "parser": name, **assess(benchmark(command, args.timeout), probes)}
            results.append(result)
            print(json.dumps(result, ensure_ascii=True), flush=True)
    if args.out:
        args.out.write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
