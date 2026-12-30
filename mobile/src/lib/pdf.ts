import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import { count, formatDate, formatDuration } from './format';
import { getLanguage } from './settings';
import { type Note, type NoteContent, sessionName, TYPE_LABEL } from './types';

// A4 dalam satuan 72 titik per inci. Isi yang panjang berlanjut ke halaman berikutnya.
const A4 = { width: 595, height: 842 };
const MARGIN = 48;

const LOGO = `<svg width="34" height="34" viewBox="190 170 640 690"><path d="M330 780V415A165 165 0 1 1 495 580L690 780" fill="none" stroke="#0E1116" stroke-width="118" stroke-linecap="round" stroke-linejoin="round"/><circle cx="495" cy="415" r="62" fill="#FF4B36"/></svg>`;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function contentHtml(content: NoteContent) {
  const sections = content.sections
    .filter((s) => s.items.length > 0)
    .map((s) => `<section><h3>${esc(s.heading)}</h3><ul>${s.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></section>`)
    .join('');
  const tasks = content.tasks.map(
    (t) => `<tr><td class="box">${t.done ? '&#10003;' : ''}</td><td>${esc(t.task)}</td><td>${esc(t.owner ?? '-')}</td><td>${esc(t.due ?? '-')}</td></tr>`,
  );
  const table = tasks.length
    ? `<section><h3>Tasks</h3><table><thead><tr><th class="box">Done</th><th>Task</th><th>Owner</th><th>Due</th></tr></thead><tbody>${tasks.join('')}</tbody></table></section>`
    : '';
  const spoke = (content.speakers ?? [])
    .filter((s) => s.points.length > 0)
    .map((s) => `<h4>${esc(s.label)}</h4><ul>${s.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>`)
    .join('');
  const speakers = spoke && `<section><h3>Who said what</h3>${spoke}</section>`;
  return `<p class="summary">${esc(content.summary)}</p>${sections}${table}${speakers}`;
}

export function noteToHtml(note: Note, sessions: Note[] = []) {
  if (!note.content) return '';
  const recaps = sessions.filter((s) => s.content);
  const duration = sessions.length ? sessions.reduce((sum, s) => sum + s.durationMs, 0) : note.durationMs;
  const meta = [TYPE_LABEL[note.type], note.topic, formatDate(note.createdAt), sessions.length ? count(sessions.length, 'session') : null, formatDuration(duration)];
  const bySession = recaps
    .map((s, i) => `<article><h2>${i + 1}. ${esc(sessionName(s))}</h2><p class="meta">${esc(`${formatDate(s.createdAt)} · ${formatDuration(s.durationMs)}`)}</p>${contentHtml(s.content!)}</article>`)
    .join('');
  return `<!DOCTYPE html><html lang="${getLanguage()}"><head><meta charset="utf-8"><style>
@page { size: A4; margin: ${MARGIN}px; }
* { box-sizing: border-box; }
body { margin: 0; font: 11px/1.55 -apple-system, Roboto, sans-serif; color: #0E1116; }
.brand { display: flex; align-items: center; gap: 8px; padding-bottom: 14px; border-bottom: 1px solid #DDE0E6; font-size: 14px; font-weight: 700; }
.brand span { font-weight: 400; color: #5B626F; }
h1 { font-size: 23px; line-height: 1.25; margin: 22px 0 6px; }
h2 { font-size: 16px; margin: 0 0 2px; }
h3 { font-size: 12.5px; margin: 0 0 5px; break-after: avoid; page-break-after: avoid; }
h4 { font-size: 11px; margin: 7px 0 2px; break-after: avoid; page-break-after: avoid; }
.meta { margin: 0; color: #5B626F; font-size: 10px; }
.summary, li { text-align: justify; -webkit-hyphens: auto; hyphens: auto; }
.summary { font-size: 12px; margin: 14px 0 16px; }
section { margin-bottom: 15px; }
ul { margin: 0; padding-left: 16px; }
li { margin-bottom: 3px; }
li, tr { break-inside: avoid; page-break-inside: avoid; }
table { width: 100%; border-collapse: collapse; }
thead { display: table-header-group; }
th { text-align: left; font-size: 9.5px; color: #5B626F; font-weight: 600; }
th, td { padding: 6px 8px 6px 0; border-bottom: 1px solid #DDE0E6; vertical-align: top; }
.box { width: 38px; }
article { margin-top: 26px; padding-top: 18px; border-top: 2px solid #0E1116; }
footer { margin-top: 26px; padding-top: 10px; border-top: 1px solid #DDE0E6; font-size: 9px; color: #5B626F; }
</style></head><body>
<div class="brand">${LOGO}<div>Recapp <span>Professional</span></div></div>
<h1>${esc(note.content.title)}</h1><p class="meta">${esc(meta.filter(Boolean).join(' · '))}</p>
${contentHtml(note.content)}${bySession}
<footer>Created with Recapp Professional by Jendela Cakra Digital.${note.isDemo ? ' Contains sample notes.' : ''}</footer>
</body></html>`;
}

/** Membuat PDF A4 lalu membuka pilihan simpan atau kirim. */
export async function exportPdf(note: Note, sessions: Note[] = []) {
  const { uri } = await Print.printToFileAsync({
    html: noteToHtml(note, sessions),
    ...A4,
    margins: { top: MARGIN, right: MARGIN, bottom: MARGIN, left: MARGIN },
  });
  // Nama berkas mengikuti judul, karena itulah yang dilihat penerimanya.
  const name = (note.content?.title ?? 'Recap').replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 80) || 'Recap';
  const file = new File(Paths.cache, `${name}.pdf`);
  if (file.exists) file.delete();
  await new File(uri).move(file);
  try {
    await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: name });
  } finally {
    // Android sudah kembali sebelum aplikasi penerima selesai membaca, jadi di sana dibiarkan di cache.
    if (Platform.OS === 'ios' && file.exists) file.delete();
  }
}
