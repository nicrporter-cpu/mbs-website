// The ICC email layout, shared by every email the Worker builds itself
// (auto-replies, newsletter confirmation, board notifications). The six Resend
// templates in ../../resend-templates use the same markup, written out by hand
// there, so a change here should be copied into them (and into Resend).
//
// Email clients ignore <style> blocks and web fonts unevenly, so everything is
// inline and table-based. Colours are the site's palette
// (design-system/tokens/colors.css): pine #1B4332, antique gold #BFA055, light
// gold #CDB878, cream #F6F3EA, secondary text #4F5F57, hairline #E0E6E2.
// The gold logo sits on pine, where the brand guide puts it. It is a PNG on the
// live site, because most email clients don't show SVG.

export const SITE = 'https://isar-case-club.com';
export const CONTACT_EMAIL = 'munichbusinesssociety@gmail.com';

const FONT = 'Arial,Helvetica,sans-serif';
const SERIF = 'Georgia,\'Times New Roman\',serif';

export const COLORS = {
  pine: '#1B4332',
  gold: '#BFA055',
  goldLight: '#CDB878',
  cream: '#F6F3EA',
  secondary: '#4F5F57',
  hairline: '#E0E6E2'
};

const FOOTER_LINE = {
  de: 'Der Isar Case Club ist ein Format der Munich Business Society e.V.',
  en: 'Isar Case Club is a format of Munich Business Society e.V.'
};

// A heading in the brand serif's email fallback.
export function heading(text) {
  return `<h1 style="margin:0 0 18px;font-family:${SERIF};font-size:22px;line-height:1.3;font-weight:bold;color:${COLORS.pine}">${text}</h1>`;
}

// The gold call-to-action button: light gold fill, pine label (5.3:1).
export function button(href, label) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 22px"><tr><td bgcolor="${COLORS.goldLight}" style="border-radius:6px;background:${COLORS.goldLight}"><a href="${href}" style="display:inline-block;padding:12px 24px;font-family:${FONT};font-size:15px;font-weight:bold;color:${COLORS.pine};text-decoration:none;border-radius:6px">${label}</a></td></tr></table>`;
}

// bodyHtml is trusted markup; anything from a form must be escaped before it
// gets here. lang picks the footer line ('de' or anything else for English).
export function emailLayout(bodyHtml, lang = 'en') {
  const de = lang === 'de';
  return `<!DOCTYPE html>
<html lang="${de ? 'de' : 'en'}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><title>Isar Case Club</title></head>
<body bgcolor="${COLORS.cream}" style="margin:0;padding:0;background:${COLORS.cream}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${COLORS.cream}" style="background:${COLORS.cream}"><tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#FFFFFF" style="max-width:560px;background:#FFFFFF;border:1px solid ${COLORS.hairline};border-radius:12px;overflow:hidden">
<tr><td bgcolor="${COLORS.pine}" style="background:${COLORS.pine};padding:26px 32px"><a href="${SITE}/" style="text-decoration:none"><img src="${SITE}/assets/icc-logo.png" width="146" height="54" alt="Isar Case Club" style="display:block;border:0;width:146px;height:54px;font-family:${SERIF};font-size:20px;color:${COLORS.gold}"></a></td></tr>
<tr><td bgcolor="${COLORS.gold}" style="height:3px;line-height:3px;font-size:0;background:${COLORS.gold}">&nbsp;</td></tr>
<tr><td style="padding:32px 32px 14px;font-family:${FONT};font-size:15px;line-height:1.65;color:${COLORS.pine}">
${bodyHtml}
</td></tr>
<tr><td style="padding:20px 32px 28px;border-top:1px solid ${COLORS.hairline};font-family:${FONT};font-size:12px;line-height:1.7;color:${COLORS.secondary}"><strong style="color:${COLORS.pine}">Isar Case Club</strong> · <a href="${SITE}/" style="color:${COLORS.secondary}">isar-case-club.com</a> · <a href="mailto:${CONTACT_EMAIL}" style="color:${COLORS.secondary}">${CONTACT_EMAIL}</a><br>${FOOTER_LINE[de ? 'de' : 'en']}</td></tr>
</table>
</td></tr></table>
</body>
</html>`;
}
