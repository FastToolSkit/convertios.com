# Report D: AdSense "Low value content", evidence assessment (9 Dec 2026)

Google does not say which pages or signals led to a rejection. This report separates what is known from what is guessed.

## 1. Official Google requirements

These come from Google's own help pages:

- **Unique content and a clear subject.** Sites need enough unique content for Google to tell what the site is about, and a reason for users to visit and return (AdSense Help 10015918).
- **Original content that attracts an audience.** The eligibility page says content must be high quality, original and attract an audience (AdSense Help 9724).
- **Wording of the rejection.** The disapproval reason says there isn't enough original, rich content of value to users, and points to Google Search's spam policies (AdSense Help 81904).
- **Screens without publisher content.** Ads may not appear on screens with no or low-value content, under construction, or used only for navigation. Ads are also barred from pages that break Search spam policies, including scaled content abuse (Publisher Policies 11112688; Google Search guidance on generative AI and scaled content).
- **No hard numbers.** Google publishes no minimum traffic, domain age, page count or word count.

## 2. Confirmed Convertios defects found in this audit

All are fixed in this branch (Report C):
- The site-wide trust pages understated server processing, naming 3 server tools when there are 17. This contradicted the tool pages.
- The Image Converter described 3 or 5 formats where 8 exist.
- Video to MP3 hid six accepted formats.
- About omitted Portuguese.

These are accuracy defects, so they bear on trust. **No evidence shows they caused the rejection.**

**Confirmed and still open:**
- **The newest pages are thin compared with the site's own standard.** Measured as visible body words excluding header, footer and related cards:

  | Pages | Words |
  |---|---|
  | `audio-formats` | 117–133, now more with the C-6 list |
  | `avi-to-mp4` | 103–118 |
  | `convert-to-jpeg` | 148–163 |
  | Established tools: `image-converter`, `audio-converter`, `png-to-jpg`, `video-converter` | 313–655 |

  These pages were added on 7–8 Dec, after the last rejection (28 Nov), so they cannot explain it. They are relevant to the next review.
- **Invalid media returns HTTP 500 `PROCESSING_FAILED`** rather than a decoding-specific message. This is a UX issue, not a policy issue.

## 3. Competitive differences (Report A)

- Competitors offer far more conversion settings and larger limits.
- Convertios's real differentiator is that most tools run in the browser without uploading, and each page says so.

**None of this is evidence about AdSense decisions.** We do not know which competitors use AdSense or how they were assessed.

## 4. Plausible explanations (unproven)

Ranked by how well they fit Google's own wording and the site's history:

1. **Scale and speed of templated content.**
   - The site has 556 indexable URLs, 139 per language.
   - It has 60 articles in each of 4 languages. 52 per language were published on one day (18 Nov), all with AI covers. About states they were written with AI help.
   - Google's scaled-content policy and the wording of rejection 81904 fit this pattern.
   - The November content rewrites (#307–#311) reduced the template repetition, but the volume remains.
2. **Very low real audience.** Search Console showed 49 clicks in 28 days (29 Nov). Google says content must "attract an audience". A reviewer may see little evidence of that.
3. **Tool pages whose main value is the tool.** A reviewer reading text could see a small amount of text per page. This is the common pattern in AdSense community answers for tool sites, but Google does not state it as a rule.

## 5. Unknowns

- Which pages the reviewer sampled, and in which language.
- Whether the Portuguese, Arabic or Spanish versions were evaluated separately.
- Whether repeated requests themselves count against the site. The "Request review" button was locked until 5 Dec, as AdSense documents after repeated rejections.

## 6. Unsupported speculation (not acted on)

None of these was found to have evidence behind it:
- AI authorship as such.
- A word-count threshold.
- "Too many pages" as a rule.
- Missing per-pair converter pages.
- Backlinks.
- Similar converter UIs.

None was used to justify a change in this branch.

## 7. Changes that may improve quality but guarantee nothing

- The accuracy fixes in this branch.
- Expanding the three thin new pages with tool-specific facts (as done for Audio Formats output settings), not generic text.
- The functional improvements in Report F, such as video resolution and trim, and JPG to PDF layout options.
- Slower publishing, and letting real traffic grow.

## 8. Readiness assessment

**The site is technically eligible:**
- ads.txt was authorized and Cloudflare was not blocking crawlers (29 Nov checks).
- Policy pages exist and are now accurate.
- The operator is named.
- The tools work: 22 of 22 production checks behaved as designed.

**Based on the evidence, an immediate re-request is not well supported:**
- The most likely factors (volume of AI-assisted multilingual content and very low traffic) are unchanged since the 28 Nov rejection.
- Three new thin pages were added after it.

**A stronger position before the next review would be:**
- This branch merged.
- The three new pages given real tool-specific content.
- Several weeks of traffic data after that.

This is an assessment, not a prediction of Google's decision. The decision to request review, and when, is the owner's.

## Sources

- AdSense Help: make sure your site's pages are ready for AdSense: https://support.google.com/adsense/answer/10015918
- AdSense Help: eligibility requirements: https://support.google.com/adsense/answer/9724
- AdSense Help: common disapproval reasons: https://support.google.com/adsense/answer/81904
- Google Publisher Policies, ads on screens without publisher content: https://support.google.com/publisherpolicies/answer/11112688
- Google Search, using generative AI content: https://developers.google.com/search/docs/fundamentals/using-gen-ai-content
- Earlier site evidence (traffic, ads.txt, Cloudflare): project note "AdSense 'Low value content': research and site check, 29 Nov 2026".
