import type { OwnershipList } from '@shelkovo/api-contracts/ownership';

import { element } from './dom';
import { ownershipForms } from './forms';
import { requestList, submissionNotice } from './requests';
import type { Close, LookupParcel, OwnershipFeedback, Submit } from './view.types';

import styles from './view.css?inline';

export type { OwnershipFeedback } from './view.types';

export function renderOwnership(
  root: HTMLElement,
  data: OwnershipList,
  signal: AbortSignal,
  submit: Submit,
  close: Close,
  lookup: LookupParcel,
  feedback?: OwnershipFeedback
): void {
  const other = typeof feedback === 'object' && !feedback.input.parcels;
  const notice = feedback ? submissionNotice(feedback, data) : undefined;
  root.classList.add('ownership');
  // При возврате через ClientRouter модуль остаётся в кеше, а head сменился.
  root.append(element('style', '', styles), ownershipForms(data, signal, submit, lookup, other));
  if (notice) {
    root.append(notice);
  }
  if (data.requests.length) {
    const requests = requestList(data.requests, close, signal);
    root.append(requests);
    if (feedback && !notice) {
      requests.scrollIntoView({ block: 'nearest' });
    }
  }
  notice?.focus();
}
