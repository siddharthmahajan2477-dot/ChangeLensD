export const aiIssueKey = /^[A-Z][A-Z0-9_]{0,49}-[1-9]\d{0,14}$/;
export const aiDraftId = /^[a-f\d]{64}$/;
export const defaultAiPolicy = Object.freeze({ read:'automatic', comment:'manual' });

export function validateAiPolicy(value) {
  if (!['manual','automatic'].includes(value?.read) || !['manual','approval'].includes(value?.comment)) {
    throw Error('Choose a supported AI policy.');
  }
  return { read:value.read, comment:value.comment };
}

export function commentDraft(value) {
  if (typeof value !== 'string') throw Error('Provide the comment text.');
  const text = value.replaceAll('\r\n','\n').trim();
  if (!text || text.length > 2700 || /[\x00-\x09\x0b-\x1f]/.test(text)) throw Error('Provide a comment of up to 2700 characters.');
  return text;
}

export function jiraCommentBody(text, draftId) {
  return {
    body:{type:'doc',version:1,content:commentDraft(text).split('\n').map(line=>({
      type:'paragraph',content:line ? [{type:'text',text:line}] : []
    }))},
    properties:[{key:'changelens.ai-draft',value:{id:draftId}}]
  };
}

export function aiActivityRow(row) {
  const { id, issueKey, source, requester, approvedBy, createdAt, updatedAt, status, commentId, link } = row;
  return {id,issueKey,source,requester,approvedBy,createdAt,updatedAt,status,commentId,
    ...(status === 'posted' && commentId && link ? {link} : {})};
}
