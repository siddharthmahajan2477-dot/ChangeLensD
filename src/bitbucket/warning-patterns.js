// JS and TS conventions only. Co-edit matches a sibling test or its __tests__ directory.
export const patterns = {
  test: /(?:\.(?:spec|test)\.[cm]?[jt]sx?$|(?:^|\/)__tests__\/[^/]+\.[cm]?[jt]sx?$)/,
  source: /\.[cm]?[jt]sx?$/,
  marker: /\b(?:it|test|describe|suite)(?:\s*\.\s*concurrent)?\s*\.\s*(?:skip|only|todo)\b|\b(?:xit|xdescribe)\s*\(/,
  testSuffix: /\.(?:spec|test)(?=\.[^.]+$)/
};
