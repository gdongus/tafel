/** Lizenzangaben eines Pakets aus seiner package.json (nur die hier geprüften Felder). */
export interface LicensePkg {
  name: string;
  license?: string;
  author?: string | { name?: string };
}

/** Name des Autors aus der package.json: String oder Objekt mit `name`. */
export function authorName(pkg: LicensePkg): string | undefined {
  return typeof pkg.author === 'string' ? pkg.author : pkg.author?.name;
}

/**
 * Strenge Lizenzprüfung für den Build: Ein Paket braucht eine Lizenzdatei oder
 * einen Lizenz-Eintrag samt Autor in der package.json. Rückgabe ist eine
 * Fehlermeldung mit Paketname oder null, wenn alles vorliegt.
 */
export function licenseProblem(pkg: LicensePkg, hasLicenseFile: boolean): string | null {
  if (hasLicenseFile) return null;
  if (pkg.license && authorName(pkg)) return null;
  return `${pkg.name}: weder Lizenzdatei noch Lizenz-Eintrag samt Autor in package.json`;
}
