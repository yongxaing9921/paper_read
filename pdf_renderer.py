import fitz  # PyMuPDF
import base64
import io


def render_pages_to_images(file_path: str, dpi: int = 144) -> list[str]:
    """Render each PDF page as a base64-encoded PNG image.

    Returns a list of base64 data URL strings (one per page).
    """
    doc = fitz.open(file_path)
    images = []

    for page_num in range(len(doc)):
        page = doc[page_num]
        # Render page to image at specified DPI
        mat = fitz.Matrix(dpi / 72, dpi / 72)
        pix = page.get_pixmap(matrix=mat)
        img_bytes = pix.tobytes("png")
        b64 = base64.b64encode(img_bytes).decode("utf-8")
        images.append(f"data:image/png;base64,{b64}")

    doc.close()
    return images
