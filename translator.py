import asyncio
import json
from typing import AsyncGenerator
from openai import AsyncOpenAI

TRANSLATION_PROMPT = """You are an expert academic translator. I will give you an image of an academic paper page. Translate ALL text on this page into Chinese.

Rules:
1. Preserve the original layout structure — if there are headings, subheadings, paragraphs, lists, footnotes, figure captions, table text, equations, maintain their relative positions and hierarchy. Do NOT rearrange sections.
2. For each logical block (heading, paragraph, caption, etc.), translate the full text accurately. Keep technical terms precise. For well-known English abbreviations (e.g., CNN, LSTM, API, BERT), keep them in English.
3. Maintain the original's academic tone — use formal, precise Chinese. Do NOT simplify or summarize.
4. If there are mathematical equations, keep the math notation exactly as-is but translate any surrounding explanatory text.
5. If there are tables, preserve the table structure and translate cell contents.
6. Output the translation in **Markdown format** with proper Markdown syntax:
   - Use `# ## ###` for headings/subheadings matching the original hierarchy
   - Use `- ` or `1. ` for ordered/unordered lists
   - Use `**bold**` for emphasis where appropriate
   - Use `> ` for blockquotes if the original has quoted text
   - Use `| ... |` for tables preserving the original table structure
   - Use ``` for code blocks/equations that should remain verbatim
   - Separate distinct sections with a blank line
7. Do NOT add commentary, meta-remarks, or explanations. Output ONLY the Chinese translation of the page content in valid Markdown format."""


async def translate_page_images(
    images: list[str],
    api_key: str,
    model: str = "GLM-5V-Turbo",
    offset_page: int = 0,
) -> AsyncGenerator[dict, None]:
    """Translate each page image using Zhipu GLM-4V vision model.

    Yields: {"page": int, "translation": str} for each translated page.
    offset_page: when passing a slice of images (e.g., only page 5), set this so
                the returned page number is correct.
    """
    client = AsyncOpenAI(
        api_key="14b307db7bf94530accc87af65d82f17.hUUUFzFJjwQ8Fnnk",
        base_url="https://open.bigmodel.cn/api/paas/v4/",
    )

    for i, image_url in enumerate(images):
        page_num = i + offset_page
        response = await client.chat.completions.create(
            model=model,
            messages=[
                {
                    "role": "user",
                    "content": [
                        {
                            "type": "image_url",
                            "image_url": {"url": image_url},
                        },
                        {
                            "type": "text",
                            "text": TRANSLATION_PROMPT,
                        },
                    ],
                }
            ],
            max_tokens=4096,
            temperature=0.3,
        )

        translation = response.choices[0].message.content or ""
        yield {"page": page_num, "translation": translation}

        await asyncio.sleep(1)
