// Form icons from assets/, shown in the teal tile on each Medications list card
// (Figma frame 09). Keys are the medications.form values from schema v1.

export const FORM_ICONS = {
  tablet: require("../../assets/tablet.png"),
  capsule: require("../../assets/capsule.png"),
  syrup: require("../../assets/syrup.png"),
  bundle: require("../../assets/pill_set.png"),
  sachet: require("../../assets/sachet.png"),
  pen: require("../../assets/pen_injector.png"),
};

export function getFormIcon(form) {
  return FORM_ICONS[form] ?? FORM_ICONS.tablet;
}
