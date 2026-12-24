import {
  ownershipCloseSchema,
  ownershipListSchema,
  ownershipParcelResultSchema,
  ownershipResultsSchema,
  ownershipSubmissionSchema
} from '@shelkovo/api-contracts/ownership';

import { checkSession, request } from '../api';
import { Changed, Expired, marker } from '../session';
import { renderOwnership, type OwnershipFeedback } from './view';
import type { Submission } from './view.types';

const path = 'ownership-requests';

export function mountOwnership(
  root: HTMLElement,
  status: HTMLElement,
  signal: AbortSignal,
  token: string,
  expected: string | undefined,
  fail: (error: unknown) => void
) {
  const check = () => {
    signal.throwIfAborted();
    checkSession(expected);
  };

  async function load(feedback?: OwnershipFeedback) {
    check();
    const response = await request(path, signal, 'GET', undefined, undefined, 404);
    check();
    if (response.status === 404) {
      status.textContent = 'Приём заявок пока закрыт.';
      return;
    }
    if (response.status !== 200) {
      throw new Error();
    }
    const data = ownershipListSchema.parse(await response.json());
    check();
    status.textContent = '';
    root.inert = false;
    const view = new AbortController();

    async function lookup(code: string, rowSignal: AbortSignal) {
      try {
        check();
        const result = await request(`${path}/parcel`, rowSignal, 'POST', token, { code });
        if (result.status !== 200) {
          throw new Error();
        }
        const { parcel } = ownershipParcelResultSchema.parse(await result.json());
        check();
        if (parcel && parcel.code !== code && !parcel.aliases.includes(code)) {
          throw new Error();
        }
        return parcel;
      } catch (error) {
        if (
          marker() !== expected ||
          (!rowSignal.aborted && (error instanceof Changed || error instanceof Expired))
        ) {
          fail(error);
        }
        throw error;
      }
    }

    async function submit(input: Submission) {
      const form = ownershipSubmissionSchema.parse(input);
      const result = await request(path, signal, 'POST', token, form);
      if (result.status !== 200) {
        throw new Error();
      }
      const results = ownershipResultsSchema.parse(await result.json());
      const count = input.parcels ? input.parcels.length : input.settlements.length;
      if (count !== results.results.length) {
        throw new Error();
      }
      return { previous: data, input, results };
    }

    async function close(number: string, action: 'cancel' | 'unlink') {
      const form = ownershipCloseSchema.parse({ number });
      const result = await request(`${path}/${action}`, signal, 'POST', token, form, 409);
      if (result.status === 409) {
        return 'Заявка изменилась. Проверьте её статус в списке.';
      }
      if (result.status !== 204) {
        throw new Error();
      }
      return action === 'cancel' ? 'Заявка отменена.' : 'Привязка снята.';
    }

    async function change(send: () => Promise<OwnershipFeedback>) {
      if (root.inert || view.signal.aborted) {
        return;
      }
      check();
      root.inert = true;
      let message;
      try {
        message = await send();
      } catch (error) {
        if (error instanceof Changed || error instanceof Expired) {
          throw error;
        }
        // Запись могла пройти до разрыва соединения. Повторяем только чтение.
        message =
          'Не удалось узнать, прошёл ли запрос. Проверьте список, прежде чем повторить действие.';
      }
      check();
      view.abort();
      root.replaceChildren();
      status.textContent = 'Обновляем список заявок…';
      await load(message);
    }

    renderOwnership(
      root,
      data,
      AbortSignal.any([signal, view.signal]),
      (input) => void change(() => submit(input)).catch(fail),
      (number, action) => void change(() => close(number, action)).catch(fail),
      lookup,
      feedback
    );
  }

  void load().catch(fail);
}
