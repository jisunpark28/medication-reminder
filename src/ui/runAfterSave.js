// What happens after a medication was saved, before the screen closes:
// the first-save permission step (system prompt) and, only when exact alarms
// are not allowed, a short explainer with a button to allow them.
// The decisions are pure and tested in src/notifications/firstSavePermission.js;
// this file only shows the Alert.

import { Alert } from "react-native";

/**
 * @param {{ afterMedicationSaved: () => Promise<object|null>,
 *   onBannerAction: (action: string) => void }} deps both come from useStartup()
 * @returns {Promise<void>} resolves when the user has dealt with the explainer
 */
export async function runAfterSave({ afterMedicationSaved, onBannerAction }) {
  const explainer = await afterMedicationSaved();
  if (!explainer) {
    return;
  }
  await new Promise((resolve) => {
    Alert.alert(
      explainer.title,
      explainer.message,
      [
        { text: "Not now", style: "cancel", onPress: resolve },
        {
          text: explainer.actionLabel,
          onPress: () => {
            onBannerAction(explainer.action);
            resolve();
          },
        },
      ],
      { cancelable: true, onDismiss: resolve }
    );
  });
}
