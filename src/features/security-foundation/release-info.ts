export type ReleaseInfo = Readonly<{gitSha:string; releaseId:string; builtAt:string; artifactVersion:string; schemaContract:string}>;
/** Public metadata only. Never serialize the environment or request. */
export function sanitizeReleaseInfo(input: Record<string, unknown>): ReleaseInfo | null {
  const {gitSha,releaseId,builtAt,artifactVersion,schemaContract}=input;
  if(typeof gitSha!=="string" || !/^[a-f0-9]{40}$/.test(gitSha) ||
     typeof releaseId!=="string" || !/^\d{1,20}-\d{1,8}$/.test(releaseId) ||
     typeof builtAt!=="string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(builtAt) ||
     !Number.isFinite(Date.parse(builtAt)) ||
     typeof artifactVersion!=="string" || artifactVersion!==gitSha.slice(0,12) ||
     typeof schemaContract!=="string" || !/^katalu-schema-[a-f0-9]{16}$/.test(schemaContract)) return null;
  return {gitSha,releaseId,builtAt,artifactVersion,schemaContract};
}
