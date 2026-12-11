import { describe, expect, it } from 'vitest';
import { licenseProblem } from '../../vite.license';

describe('License_When_a_package_has_a_license_file', () => {
  it('then_it_passes_without_license_entry_or_author', () => {
    expect(licenseProblem({ name: 'ohne-angaben' }, true)).toBeNull();
  });
});

describe('License_When_a_package_has_no_license_file_but_license_and_author', () => {
  it('then_it_passes_with_author_as_string', () => {
    expect(licenseProblem({ name: 'mit-string', license: 'MIT', author: 'Ada <ada@example.com>' }, false)).toBeNull();
  });

  it('then_it_passes_with_author_as_object_with_name', () => {
    expect(licenseProblem({ name: 'mit-objekt', license: 'MIT', author: { name: 'Ada' } }, false)).toBeNull();
  });
});

describe('License_When_a_package_has_neither_license_file_nor_license_and_author', () => {
  it('then_it_fails_and_names_the_package', () => {
    expect(licenseProblem({ name: 'nackt' }, false)).toContain('nackt');
    expect(licenseProblem({ name: 'nur-lizenz', license: 'MIT' }, false)).toContain('nur-lizenz');
    expect(licenseProblem({ name: 'nur-autor', author: 'Ada' }, false)).toContain('nur-autor');
    expect(licenseProblem({ name: 'autor-ohne-name', license: 'MIT', author: {} }, false)).toContain('autor-ohne-name');
    expect(licenseProblem({ name: 'autor-leer', license: 'MIT', author: '' }, false)).toContain('autor-leer');
  });
});
