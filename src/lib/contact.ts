export const WHATSAPP_NUMBER = "525517896003";

export const HOURS = "Lun–Vie 8:30–18:00 · Sáb 8:30–14:00";

export const SOCIAL = {
  // TODO: URL real del cliente
  facebook: "https://www.facebook.com/",
  // TODO: URL real del cliente
  instagram: "https://www.instagram.com/",
  // TODO: URL real del cliente
  tiktok: "https://www.tiktok.com/",
};

export function whatsappUrl(text: string): string {
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;
}
