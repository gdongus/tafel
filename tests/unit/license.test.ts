import { describe, expect, it } from 'vitest';
import { licenseProblem } from '../../vite.license';

describe('License_When_a_package_has_a_license_file', () => {
  it('then_it_passes_without_license_entry_or_author', () => {
    expect(licenseProblem({ name: 'no-metadata' }, true)).toBeNull();
  });
});

describe('License_When_a_package_has_no_license_file_but_license_and_author', () => {
  it('then_it_passes_with_author_as_string', () => {
    expect(licenseProblem({ name: 'string-author', license: 'MIT', author: 'Ada <ada@example.com>' }, false)).toBeNull();
  });

  it('then_it_passes_with_author_as_object_with_name', () => {
    expect(licenseProblem({ name: 'object-author', license: 'MIT', author: { name: 'Ada' } }, false)).toBeNull();
  });
});

describe('License_When_a_package_has_neither_license_file_nor_license_and_author', () => {
  it('then_it_fails_and_names_the_package', () => {
    expect(licenseProblem({ name: 'empty-package' }, false)).toContain('empty-package');
    expect(licenseProblem({ name: 'license-only', license: 'MIT' }, false)).toContain('license-only');
    expect(licenseProblem({ name: 'author-only', author: 'Ada' }, false)).toContain('author-only');
    expect(licenseProblem({ name: 'unnamed-author', license: 'MIT', author: {} }, false)).toContain('unnamed-author');
    expect(licenseProblem({ name: 'empty-author', license: 'MIT', author: '' }, false)).toContain('empty-author');
  });
});
