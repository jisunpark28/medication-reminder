/**
 * The privacy policy, as data. toPrivacyMarkdown() renders it to exactly the
 * text of docs/privacy-policy.md (a test keeps the two identical), so the
 * screen and the doc cannot drift apart. Edit both together.
 */
export const PRIVACY_POLICY = {
  title: "Privacy Policy",
  updated: "2026-12-16",
  intro:
    "medication-reminder (version 1.0) is a personal medication reminder app for Android. This policy explains what the app does with your information.",
  sections: [
    {
      heading: "What the app stores",
      bullets: [
        "Your medications: name, form, dosage, instructions, prescriber, and reminder schedule.",
        "Your dose history: when each dose was taken, skipped, or missed, and any note you add.",
        "Your app settings, such as when you accepted the first-launch notice, whether notifications were already requested, and your Reduce Motion choice.",
      ],
    },
    {
      heading: "Where your data is stored",
      paragraphs: [
        "All of this is stored only on your phone, in a local SQLite database. The app has no account, no sign-up, and no server. It does not send your medication or dose data over the network.",
      ],
    },
    {
      heading: "Backups and new phones",
      paragraphs: [
        "The app sets android:allowBackup to false, so Android does not copy the database to Google Backup. In version 1.0, your data does not transfer when you switch phones.",
      ],
    },
    {
      heading: "Notifications and alarms",
      paragraphs: [
        "The app asks for permission to show notifications (POST_NOTIFICATIONS) and, on Android 12 and later, to schedule exact alarms (SCHEDULE_EXACT_ALARM). These permissions are used only to show your medication reminders at the times you set. Lock screen reminders use generic text by default.",
      ],
    },
    {
      heading: "No ads, analytics, or tracking",
      paragraphs: ["The app contains no advertising, no analytics, and no tracking of your activity."],
    },
    {
      heading: "Deleting your data",
      bullets: [
        "To remove one medication, open it in the app and tap Delete Medication. Its reminders are cancelled and it no longer appears in your list. Past dose history stays on your phone.",
        "To remove all app data, clear the app's storage in Android Settings (Apps, medication-reminder, Storage, Clear data), or uninstall the app.",
      ],
    },
    {
      heading: "Medical notice",
      paragraphs: [
        "This app is not a medical device. It is a reminder tool only and does not provide medical advice, diagnosis, or treatment recommendations.",
      ],
    },
    {
      heading: "Changes to this policy",
      paragraphs: [
        "If a later version uses your data differently, such as the cloud sync planned for version 1.1, this policy will be updated before that version is released.",
      ],
    },
    {
      heading: "Contact",
      paragraphs: [
        "Questions about this policy: open an issue at https://github.com/jisunpark28/medication-reminder/issues",
      ],
    },
  ],
};

/**
 * Render the policy as markdown with LF line endings.
 * @param {typeof PRIVACY_POLICY} policy
 */
export function toPrivacyMarkdown(policy) {
  const blocks = [`# ${policy.title}`, `Last updated: ${policy.updated}`, policy.intro];
  for (const section of policy.sections) {
    blocks.push(`## ${section.heading}`);
    for (const paragraph of section.paragraphs || []) blocks.push(paragraph);
    if (section.bullets) blocks.push(section.bullets.map((item) => `- ${item}`).join("\n"));
  }
  return blocks.join("\n\n") + "\n";
}
