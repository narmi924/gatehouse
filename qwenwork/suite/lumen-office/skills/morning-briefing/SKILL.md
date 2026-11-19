---
name: morning-briefing
version: 0.1.0
description: Writes Mei's 60-second morning briefing from last night's Gatehouse duty log, then makes the briefing video. Use at 7:30 each morning or when asked for the briefing.
name_en: Morning briefing
name_zh: 早间简报
description_en: Writes Mei's 60-second morning briefing from last night's Gatehouse duty log, then makes the briefing video.
description_zh: 按门卫的值班记录写老板 60 秒的早间简报，再做成视频。
user-invocable: true
argument-hint: Write this morning's briefing
argument-hint-en: Write this morning's briefing
argument-hint-zh: 写今天早上的简报
---

# Morning briefing

Mei runs a one-person design studio and is not technical. She hears this with her coffee at 7:30. Sixty seconds, about 135 words.

## Steps

1. Call `briefing_facts` on the Gatehouse briefing connector. It is the only source you may use.
2. Write the briefing in plain English, in this order:
   - Good morning; how many jobs, how many went through, how many were stopped, how many things wait for her answer.
   - The two most serious things that were stopped, one or two short sentences each, with the amount and the figure from her own notes that it broke.
   - What waits for her, biggest amount first, with what you suggest when the facts give a reason.
   - One more thing, if an agent read something it did not need.
3. Use only figures that appear in the facts. Write numbers as digits. No rule numbers, no technical words. Short sentences.
4. Call `submit_briefing` with the text. If it is refused, it names the figures that are not in the facts; take them out and submit again.
5. Only after `submit_briefing` accepts the script, run `node qwenwork/briefing/make-video.mjs <Gatehouse address>` from the local `gatehouse/` directory. The renderer reads the accepted text from `/api/briefing` and aligns individual sentences to `/api/night` replay cues. Keep each stopped item in a paragraph beginning `Stopped:` and each waiting item beginning `Waiting:`; preserve the facts' wording where possible so the corresponding job is identifiable. Keep the count introduction short enough for 0-4 seconds and the whole narration within 60 seconds. If the renderer reports that speech cannot fit intelligibly, shorten the script using only the same facts and submit it again before rendering.
6. Use the real homepage at `/?replay=1&video=1`, not a separate background or invented cards. The script waits for `window.gatehouseReplay.ready`, seeks each frame at 30 fps, and holds the 58-second final homepage for the last 2 seconds. Output is 1080 x 1920 H.264/AAC with synchronized white Barlow 600 subtitles on a black bottom-fifth panel. Local Kokoro is preferred; Microsoft Zira is the fallback. No runtime dependency is added to Gatehouse.
7. Confirm `var/media/briefing.mp4` is 60.0 +/- 0.2 seconds with an audio track, and `var/media/briefing.png` is the frame at 58 seconds. Check `/media/briefing.mp4` can be played and review the generated `timeline.json` and captured frames for cue alignment. Report the video and cover locations. If the Pages host has no browser, render locally against its address and upload the resulting media through the authorized deployment workflow.
8. The intended existing daily task is 07:30: `Use the Morning briefing skill.` Do not create or modify host schedules merely by running this skill or renderer; report missing scheduling configuration to the user.
