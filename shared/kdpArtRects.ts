/**
 * Art rectangles (source px x0,y0,x1,y1) inside the stored 1024x1024 framed-poster covers of KDP_UPLOAD_NOW.
 * null = full-bleed art (no frame to remove). Keyed by draftId. Measured with gamma-lifted views.
 */
export const KDP_ART_RECTS: Record<number, [number, number, number, number] | null> = {
  630: null, // #1 — new full-bleed cover (A Carpenter's Quiet Promise, 2026-12); old framed cover was [223,107,802,920]
  629: [228,129,816,901], // #2
  635: [216,102,810,930], // #3
  640: [212,94,736,931], // #4
  708: [167,56,856,950], // #5
  709: [170,68,853,954], // #6
  717: null, // #7
  627: [232,105,822,920], // #8
  628: [224,31,889,919], // #9
  212: null, // #10
  106: [205,80,818,943], // #11
  718: [168,41,806,906], // #12
  254: null, // #13
  711: [164,92,859,929], // #14
  28: null, // #15
  75: null, // #16
  639: [95,36,831,919], // #17
  632: [217,76,839,969], // #18
  634: [203,86,816,934], // #19
  637: [217,95,827,918], // #20
  638: [250,112,770,905], // #21
  712: [167,47,855,961], // #22
  244: null, // #23
  // Kids pack (tmp/kdp-kids-upload-now)
  725: [144, 44, 878, 958], // Captain Whiskers — framed
  696: null, // Secret Library — full-bleed
  724: null, // Luna Ortiz — full-bleed
  723: [161, 58, 864, 950], // Clockwork Forest — framed
  217: null, // #24
  515: null, // #25
  282: [195,57,830,961], // #26
  716: null, // #27
  612: [197,66,875,957], // #28
  613: [208,105,815,919], // #29
  614: [200,34,859,1006], // #30
  714: [154,25,867,992], // #31
  707: [135,28,886,994], // #32
  615: [200,46,828,968], // #33
  616: [168,144,788,965], // #34
  262: null, // #35
  270: null, // #36
  617: [126,77,835,929], // #37
  149: null, // #38
  501: [256,102,828,957], // #39
  220: null, // #40
};

/** Max fraction of art width that may be cropped to reach the portrait ratio (title-safe). */
export const KDP_CROP_LIMIT_BY_DRAFT: Record<number, number> = {
  515: 0.08, // Influencer Cult — wide title
  262: 0.08, // Clockmaker's Heir — wide title
  716: 0.08, // Afterlight — wide title
  711: 0.12, // Love in Extra Innings — wide art, title has side margin
  638: 0.06,
  724: 0.08, // Luna Ortiz — wide title (kids pack)

};
