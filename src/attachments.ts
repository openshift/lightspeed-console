import { Attachment } from './types';

export enum AttachmentTypes {
  Events = 'Events',
  Log = 'Log',
  YAML = 'YAML',
  YAMLFiltered = 'YAML filtered',
  YAMLUpload = 'YAMLUpload',
}

export const isAttachmentChanged = (attachment: Attachment): boolean =>
  attachment?.originalValue !== undefined && attachment.originalValue !== attachment.value;

export const toOLSAttachment = (attachment: Attachment) => {
  let attachmentType = 'api object';
  if (attachment.attachmentType === AttachmentTypes.Events) {
    attachmentType = 'event';
  }
  if (attachment.attachmentType === AttachmentTypes.Log) {
    attachmentType = 'log';
  }

  return {
    attachment_type: attachmentType,
    content: attachment.value,
    content_type:
      attachment.attachmentType === AttachmentTypes.Log ? 'text/plain' : 'application/yaml',
  };
};
