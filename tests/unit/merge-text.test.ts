import { describe, expect, it } from 'vitest';
import { mergeText } from '../../src/model/board';

describe('MergeText_When_two_people_change_the_same_text', () => {
  it('then_changes_at_different_places_are_both_kept', () => {
    expect(mergeText('Start', 'Start-A', 'B-Start')).toBe('B-Start-A');
  });

  it('then_replacing_the_whole_text_leaves_no_rest_of_the_other_wording', () => {
    expect(mergeText('Start', 'Mine', 'Theirs')).toBe('Mine');
  });

  it('then_clearing_does_not_cut_the_new_wording_of_the_other_person', () => {
    expect(mergeText('old', '', 'remote')).toBe('remote');
  });
});
