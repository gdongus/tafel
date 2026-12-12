/** Package metadata used by the build to check licenses. */
export interface LicensePkg {
  name: string;
  license?: string;
  author?: string | { name?: string };
}

/** Read the author from either a string or an object with a `name` field. */
export function authorName(pkg: LicensePkg): string | undefined {
  return typeof pkg.author === 'string' ? pkg.author : pkg.author?.name;
}

/** Require a license file or both a license and an author in package.json. */
export function licenseProblem(pkg: LicensePkg, hasLicenseFile: boolean): string | null {
  if (hasLicenseFile) return null;
  if (pkg.license && authorName(pkg)) return null;
  return `${pkg.name}: provide a license file or specify both license and author in package.json`;
}
