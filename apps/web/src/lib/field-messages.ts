// Plain-language field errors. Schema messages ("Too small: expected string
// to have >=5 characters") are written for developers, so forms show these
// instead, keyed by the field path the schema or API reports.
const messages: Record<string, string> = {
  name: 'Enter your name, at least 2 characters.',
  email: 'Enter an email address, like name@example.com.',
  password: 'Use a password of 12 to 128 characters.',
  confirmation: 'The passwords do not match.',
  title: 'Give the report a short title, 5 to 140 characters.',
  description: 'Describe the issue in 10 to 3,000 characters.',
  category: 'Choose a category.',
  addressText: 'Enter a nearby street or landmark, at least 3 characters.',
  mediaIds: 'Add at least one photo of the issue (up to 5).',
  consent: 'Confirm you have removed personal information before sending.',
};

export function fieldMessages(
  issues: { path: string; message: string }[],
  overrides: Record<string, string> = {},
) {
  return Object.fromEntries(
    issues.map(({ path, message }) => {
      const key = path.split('.')[0] ?? path;
      return [path, overrides[key] ?? messages[key] ?? message];
    }),
  );
}
