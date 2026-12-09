/**
 * Text for the Safety & Privacy Notice screen. DISCLAIMER is the sentence from
 * docs/01-prd.md; the cards use the wording of the onboarding wireframe.
 */
export const DISCLAIMER =
  "Not a medical device. Intended strictly as a personal medication reminder aid and does not provide medical advice, diagnosis, or treatment recommendations.";

export const NOTICE_CARDS = [
  {
    icon: "medkit-outline",
    title: "Not a medical device",
    body: "This app is a reminder tool only. It does not provide medical advice or replace care from a healthcare professional.",
  },
  {
    icon: "phone-portrait-outline",
    title: "Stored only on this device",
    body: "Your medication list and dose history stay in local storage on this phone. Nothing is uploaded to the cloud in v1.0.",
  },
];
