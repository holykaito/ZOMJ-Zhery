// Tiny safe markup for system announcements: **đậm**  __nghiêng__  ^^lớn^^  {red|chữ}  (red, blue, green, gold). Line breaks are kept.
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
export function richHtml(src: string): string {
  let s = esc(src);
  s = s.replace(/\*\*([\s\S]+?)\*\*/g, '<b>$1</b>').replace(/__([\s\S]+?)__/g, '<i>$1</i>').replace(/\^\^([\s\S]+?)\^\^/g, '<span class="rt-big">$1</span>');
  s = s.replace(/\{(red|blue|green|gold)\|([\s\S]+?)\}/g, '<span class="rt-$1">$2</span>');
  return s.replace(/\r?\n/g, '<br>');
}
