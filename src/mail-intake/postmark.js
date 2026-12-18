import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { isUtf8 } from 'node:buffer';
import { verifyMailboxProof } from './gateway-proof.js';

const digest = (value) => createHash('sha256').update(value).digest();
const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const id = /^\d{1,20}$/;

function authorized(headers, secret) {
  const values = Object.entries(headers ?? {})
    .filter(([name]) => name.toLowerCase() === 'authorization')
    .flatMap(([, value]) => value);
  if (values.length !== 1 || typeof values[0] !== 'string' || values[0].length > 512) return false;
  const expected = Buffer.from(`changelens:${secret}`).toString('base64');
  const match = /^Basic ([A-Za-z0-9+/]+={0,2})$/i.exec(values[0]);
  return Boolean(match && timingSafeEqual(digest(match[1]), digest(expected)));
}

function normalize(body, senders, codes, receiver) {
  if (typeof body !== 'string' || Buffer.byteLength(body) > 512 * 1024) return null;
  let mail;
  try { mail = JSON.parse(body); } catch { return null; }
  const sender = typeof mail?.FromFull?.Email === 'string' ? mail.FromFull.Email.trim().toLowerCase() : '';
  const originalRecipient = typeof mail?.OriginalRecipient === 'string' ? mail.OriginalRecipient.trim().toLowerCase() : '';
  if (receiver && receiver !== originalRecipient) return null;
  const messageId = mail?.MessageID;
  if (!senders.includes(sender) || typeof messageId !== 'string' ||
      !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(messageId)) return null;
  const subject = typeof mail.Subject === 'string' ? mail.Subject.replace(/[\r\n\t]+/g, ' ').trim() : '';
  let text = typeof mail.TextBody === 'string' ? mail.TextBody.trim() : '';
  const authorization = /^ChangeLens-Code:[ \t]*([A-Za-z0-9_-]{32,128})[ \t]*(?:\r?\n|$)/i.exec(text);
  if (codes) {
    const expected = Object.hasOwn(codes, sender) ? codes[sender] : '';
    if (!authorization || !/^[a-f0-9]{64}$/.test(expected) ||
        !timingSafeEqual(digest(authorization[1]), Buffer.from(expected, 'hex'))) return null;
  }
  if (authorization) text = text.slice(authorization[0].length).trim();
  const reference = /^ChangeLens-Change-ID:[ \t]*([A-Za-z0-9][A-Za-z0-9-]{2,63})[ \t]*(?:\r?\n|$)/i.exec(text);
  if (reference) text = text.slice(reference[0].length).trim();
  if (!subject || !text || !Array.isArray(mail.Attachments)) return null;
  const attachments = mail.Attachments.map(item => ({
    name: typeof item?.Name === 'string' ? item.Name.slice(0, 180).replace(/[^A-Za-z0-9._ -]/g, '_') : 'Unnamed attachment',
    content: item?.Content
  }));
  const headers=Array.isArray(mail.Headers)?mail.Headers:[];
  const header=name=>headers.find(h=>String(h?.Name).toLowerCase()===name)?.Value;
  const originalMessage=header('message-id');
  return { sender, messageId: messageId.toLowerCase(), subject: subject.slice(0, 255), text, attachments, codeChecked: Boolean(codes),
    originalMessage:typeof originalMessage==='string' && /^<[^<>\s]{1,200}>$/.test(originalMessage)?originalMessage:null,
    mailboxHash:String(mail.MailboxHash||''), automated:Boolean(header('auto-submitted') && header('auto-submitted')!=='no'),
    reference: reference?.[1].toLowerCase() ?? '' };
}

export function attachmentMultipart(attachments) {
  const boundary = 'cl-' + randomBytes(24).toString('hex');
  const chunks = [];
  let total = 0;
  let count = 0;
  for (const { name, content } of attachments.slice(0, 5)) {
    if (!/^[A-Za-z0-9][A-Za-z0-9._ -]{0,175}\.(?:txt|log|csv|pdf|png|jpe?g)$/i.test(name) ||
        typeof content !== 'string' || content.length > 350000 ||
        !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(content)) continue;
    const bytes = Buffer.from(content, 'base64');
    if (!bytes.length || total + bytes.length > 256 * 1024) continue;
    const extension = name.split('.').at(-1).toLowerCase();
    if (extension === 'pdf' && bytes.subarray(0, 5).toString() !== '%PDF-') continue;
    if (extension === 'png' && bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') continue;
    if (['jpg', 'jpeg'].includes(extension) && bytes.subarray(0, 3).toString('hex') !== 'ffd8ff') continue;
    if (['txt', 'log', 'csv'].includes(extension) && (!isUtf8(bytes) || bytes.includes(0))) continue;
    chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: application/octet-stream\r\n\r\n`), bytes, Buffer.from('\r\n'));
    total += bytes.length;
    count++;
  }
  return { count, contentType: `multipart/form-data; boundary=${boundary}`,
    body: Buffer.concat([...chunks, Buffer.from(`--${boundary}--\r\n`)]) };
}

export function jiraIssue(mail, projectId, issueTypeId, marker, source = 'email intake') {
  const lines = [
    `Received via ChangeLens ${source}. Sender as reported by the mail provider: ${mail.sender}`,
    ...(mail.codeChecked ? ['The configured sender intake code was validated.'] : []),
    ...(mail.mailboxVerified ? ['The configured mail gateway attested to the sender identity for this delivery.'] : []),
    '',
    ...mail.text.slice(0, 16000).split(/\r\n|\r|\n/, 500),
    ...(mail.text.length > 16000 || mail.text.split(/\r\n|\r|\n/, 501).length > 500 ? ['[Email body truncated. Review the original email for the full text.]'] : [])
  ];
  if (mail.attachments.length) {
    lines.push(`Files in original email (${mail.attachments.length}): ${mail.attachments.slice(0, 10).map(file => file.name).join(', ')}. Check Jira attachments for uploaded files.`);
  }
  return {
    fields: {
      project: { id: projectId },
      issuetype: { id: issueTypeId },
      summary: mail.subject,
      labels: [marker, ...(mail.reference ? [`cl-change-${mail.reference}`] : [])],
      description: {
        version: 1, type: 'doc',
        content: lines.map(line => ({
          type: 'paragraph', content: line ? [{ type: 'text', text: line }] : []
        }))
      }
    }
  };
}

export async function receivePostmark(request, config, { reserve, read, create, findCreated, save, report, upload, indexIssue, findExistingChange, receiveReply, startCorrespondence, mayProcessMail }) {
  const { secret, projectId, issueTypeId, allowedSenders } = config;
  const senders = (allowedSenders ?? '').split(',').map(value => value.trim().toLowerCase()).filter(Boolean);
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(secret ?? '') || !id.test(projectId ?? '') ||
      !id.test(issueTypeId ?? '') || !senders.length || senders.some(sender => !email.test(sender))) return 'unavailable';
  if (!authorized(request?.headers, secret)) return 'unauthorized';
  if (request.method !== 'POST') return 'invalid';
  let codes;
  if (config.senderCodeHashes) {
    try { codes = JSON.parse(config.senderCodeHashes); } catch { return 'unavailable'; }
    if (!codes || typeof codes !== 'object' || Array.isArray(codes) ||
        senders.some(sender => !Object.hasOwn(codes, sender) || !/^[a-f0-9]{64}$/.test(codes[sender]))) return 'unavailable';
  }
  const mail = normalize(request.body, senders, codes, config.receiver);
  if (!mail) return 'invalid';
  if (config.mailboxGatewaySecret) {
    if (!verifyMailboxProof(request, { secret: config.mailboxGatewaySecret, sender: mail.sender, messageId: mail.messageId })) return 'invalid';
    mail.mailboxVerified = true;
  }
  const marker = 'cl-email-' + digest(mail.messageId).toString('hex');
  if(mail.automated)return 'accepted';
  if (mayProcessMail) {
    try { if (!await mayProcessMail()) return 'unavailable'; }
    catch { return 'unavailable'; }
  }
  if(mail.mailboxHash.startsWith('cl-')){
    try{return receiveReply?await receiveReply(mail):'invalid';}catch{return 'unavailable';}
  }
  try {
    await reserve(marker, { state: 'reserved', projectId, at: new Date().toISOString(), fileCount: mail.attachments.length });
  } catch {
    // A replay may reconcile an existing issue but never starts a second Jira write.
    try {
      const receipt = await read(marker);
      if (['created', 'duplicate-review'].includes(receipt?.state)) return 'accepted';
      if (receipt?.state !== 'reserved') return 'unavailable';
      const issueKey = await findCreated(projectId, marker);
      if (!issueKey) return 'unavailable';
      await save(marker, { ...receipt, state: 'created', issueKey, attachmentStatus: receipt.fileCount ? 'manual-review' : 'none' });
      return 'accepted';
    }
    catch { return 'unavailable'; }
  }
  try {
    if (mail.reference && findExistingChange && await findExistingChange(projectId, mail.reference)) {
      await save(marker, { state: 'duplicate-review', projectId, at: new Date().toISOString(), reference: mail.reference, fileCount: mail.attachments.length });
      return 'accepted';
    }
    const response = await create(jiraIssue(mail, projectId, issueTypeId, marker));
    const issue = response.status === 201 ? await response.json() : null;
    if (!/^[A-Z][A-Z0-9_]*-\d+$/.test(issue?.key ?? '')) {
      report({ marker, reason: 'jira-create-unconfirmed', httpStatus: response.status });
      return 'unavailable';
    }
    const receipt = { state: 'created', projectId, issueKey: issue.key, at: new Date().toISOString(), fileCount: mail.attachments.length };
    await save(marker, { ...receipt, attachmentStatus: receipt.fileCount ? 'manual-review' : 'none' });
    if (indexIssue) {
      try { await indexIssue(issue, mail); } catch { report({ marker, reason: 'duplicate-index-unconfirmed' }); }
    }
    if(startCorrespondence){try{await startCorrespondence(issue,mail);}catch{report({marker,reason:'acknowledgement-unconfirmed'});}}
    if (receipt.fileCount && upload) {
      const files = attachmentMultipart(mail.attachments);
      let attachmentStatus = 'manual-review';
      if (files.count) {
        try {
          const confirmed = await upload(issue.key, files);
          if (confirmed) attachmentStatus = files.count === receipt.fileCount ? 'uploaded' : 'partial';
        } catch { /* Jira may have accepted the bytes. Keep the receipt for manual review. */ }
      }
      await save(marker, { ...receipt, attachmentStatus });
    }
    return 'accepted';
  } catch {
    report({ marker, reason: 'intake-unconfirmed' });
    return 'unavailable';
  }
}
