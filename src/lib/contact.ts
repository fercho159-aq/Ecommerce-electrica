// Líneas que reciben cotizaciones; /wa las reparte una y una. La primera es la que se muestra.
export const WHATSAPP_NUMBERS = ["525537049622"];
export const WHATSAPP_NUMBER = WHATSAPP_NUMBERS[0];
export const WHATSAPP_DISPLAY = "55 3704 9622";

// Teléfonos de llamada (no WhatsApp)
export const CALL_PHONES = [
  { display: "55 5539 8186", tel: "+525555398186" },
  { display: "55 5539 6882", tel: "+525555396882" },
];

export const HOURS = "Lun–Vie 8:30–18:00 · Sáb 8:30–14:00";

// Cuentas oficiales, según electrica-sanmiguel.com (sección Redes sociales)
export const SOCIAL = {
  facebook: "https://www.facebook.com/electricasanmigueldemexico",
  instagram: "https://www.instagram.com/electricasanmiguel/",
  tiktok: "https://www.tiktok.com/@electricasanmiguel",
};

export function whatsappUrl(text: string): string {
  return `/wa?text=${encodeURIComponent(text)}`;
}
