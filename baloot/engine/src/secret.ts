/** كلمة سر الغش: بصمتها فقط، والتحقق نفسه في الجهاز والسيرفر */
const HASH = 'e7587adabc990460c5533679e0eef8106af85b7946dfd815b071790aed017076';
export const normalSecret = (t: string): string => t.trim().toUpperCase().replace(/[\u0660-\u0669]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
export async function isSecret(t: unknown): Promise<boolean> {
  if (typeof t !== 'string' || t.length > 40) return false;
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('baloot:' + normalSecret(t)));
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('') === HASH;
}
