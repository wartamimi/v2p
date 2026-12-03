"""Synthesize one piece of narration with Microsoft Edge neural voices.

Usage: python3 tts.py request.json
request.json: {"text": str, "voice": str, "rate": "+8%", "audio": path.mp3, "words": path.json}
Writes the MP3 and a JSON list of {"text", "startMs", "endMs"} word timings.
"""

import asyncio
import json
import sys

import edge_tts


async def main(req_path: str) -> None:
    with open(req_path, encoding="utf-8") as f:
        req = json.load(f)

    communicate = edge_tts.Communicate(
        req["text"], req["voice"], rate=req.get("rate", "+0%"), boundary="WordBoundary"
    )
    words = []
    with open(req["audio"], "wb") as audio:
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                audio.write(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                start = chunk["offset"] / 10_000  # 100 ns units -> ms
                words.append(
                    {
                        "text": chunk["text"],
                        "startMs": round(start),
                        "endMs": round(start + chunk["duration"] / 10_000),
                    }
                )

    with open(req["words"], "w", encoding="utf-8") as f:
        json.dump(words, f, ensure_ascii=False)


if __name__ == "__main__":
    asyncio.run(main(sys.argv[1]))
