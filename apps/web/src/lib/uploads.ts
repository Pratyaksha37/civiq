import { uploadResponseSchema } from '@civiq/shared';
import { accountRequest } from './account-api';

export interface UploadContext {
  csrfToken?: string;
  guestToken?: string;
  issuePublicId?: string;
  kind: 'BEFORE' | 'AFTER';
}
export async function uploadImage(
  file: File,
  context: UploadContext,
  progress: (value: number) => void,
) {
  const intent = uploadResponseSchema.parse(
    await accountRequest('media/upload-intents', {
      method: 'POST',
      body: {
        mimeType: file.type,
        sizeBytes: file.size,
        kind: context.kind,
        ...(context.issuePublicId
          ? { issuePublicId: context.issuePublicId }
          : {}),
      },
      ...context,
    }),
  ).data;
  await new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('PUT', intent.uploadUrl);
    request.setRequestHeader('Content-Type', file.type);
    if (intent.storage === 'local') {
      request.setRequestHeader('X-Upload-Token', intent.uploadToken ?? '');
      request.setRequestHeader('X-Civiq-Request', '1');
      if (context.csrfToken)
        request.setRequestHeader('X-CSRF-Token', context.csrfToken);
      if (context.guestToken)
        request.setRequestHeader('X-Guest-Token', context.guestToken);
    } else request.setRequestHeader('x-amz-server-side-encryption', 'AES256');
    request.upload.onprogress = (event) => {
      if (event.lengthComputable)
        progress(Math.round((event.loaded / event.total) * 90));
    };
    request.onload = () =>
      request.status >= 200 && request.status < 300
        ? resolve()
        : reject(new Error('Image upload failed. Please retry.'));
    request.onerror = () =>
      reject(new Error('Upload interrupted. Check your connection and retry.'));
    request.timeout = 60_000;
    request.ontimeout = () =>
      reject(new Error('Upload timed out. Please retry.'));
    request.send(file);
  });
  await accountRequest(`media/${intent.mediaId}/complete`, {
    method: 'POST',
    body: {},
    ...context,
  });
  progress(100);
  return intent.mediaId;
}
