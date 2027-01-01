// Copyright 2026 Parity Technologies (UK) Ltd.
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it, onTestFinished } from 'vitest';
import { bindRecordingSentry } from '@dotli/metrics/testing';
import { bindLogSink } from '@dotli/shared';
import { copyAppLink } from './copyAppLink.js';

const URL = 'https://myapp.dot.li/';

describe('copyAppLink', () => {
  it("As a visitor whose browser cannot run the app, I copy its link and am told it's copied", async () => {
    // Given
    const copied: string[] = [];
    const notices: Parameters<Parameters<typeof copyAppLink>[0]['notify']>[0][] = [];
    const clipboard = {
      writeText: (text: string) => {
        copied.push(text);
        return Promise.resolve();
      },
    };

    // When
    await copyAppLink({ url: URL, clipboard, notify: notice => notices.push(notice) });

    // Then
    expect(copied).toEqual([URL]);
    expect(notices).toEqual([{ label: 'Link copied', text: URL }]);
  });

  it.each([
    ['refuses the copy', { writeText: () => Promise.reject(new Error('NotAllowedError')) }],
    ['has no clipboard', undefined],
  ])(
    'As a visitor whose browser %s, I am shown the address to copy by hand until I close it',
    async (_label, clipboard) => {
      // Given
      onTestFinished(bindLogSink({ emit: () => undefined }));
      const sentry = bindRecordingSentry({ onFinished: onTestFinished });
      const notices: Parameters<Parameters<typeof copyAppLink>[0]['notify']>[0][] = [];

      // When
      await copyAppLink({ url: URL, clipboard, notify: notice => notices.push(notice) });

      // Then
      expect(notices).toEqual([{ label: "Couldn't copy the link", text: URL, dismissMs: 0 }]);
      expect(sentry.counted('app.run')).toEqual([{ outcome: 'error', reason: 'copy_refused' }]);
    },
  );
});
