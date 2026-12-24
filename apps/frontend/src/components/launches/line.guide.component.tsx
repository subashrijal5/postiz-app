'use client';

import { FC } from 'react';
import { useT } from '@gitroom/react/translation/get.transation.service.client';

export const LineGuide: FC = () => {
  const t = useT();

  return (
    <div className="flex flex-col gap-[12px] pt-[10px] text-[14px] max-w-[520px]">
      <div>
        {t(
          'line_guide_intro',
          'You only do this once. You need a LINE Official Account, and you must be its admin.'
        )}
      </div>
      <a
        href="https://manager.line.biz/"
        target="_blank"
        rel="noopener noreferrer"
        className="underline font-[600]"
      >
        {t('line_guide_open', 'Open LINE Official Account Manager')} ↗
      </a>
      <ol className="list-decimal ps-[20px] flex flex-col gap-[8px]">
        <li>
          {t(
            'line_guide_step_1',
            'Choose your account, then open Settings (設定) and Messaging API.'
          )}
        </li>
        <li>
          {t(
            'line_guide_step_2',
            'Click "Enable Messaging API" (Messaging APIを利用する). If you already see a Channel ID, go to step 4.'
          )}
        </li>
        <li>
          {t(
            'line_guide_step_3',
            'When LINE asks for a provider, choose your own company, or create it if it is not listed. It cannot be changed later. If LINE asks for a privacy policy, paste the link from your website.'
          )}
        </li>
        <li>
          {t(
            'line_guide_step_4',
            'Copy the Channel ID and Channel secret, and paste them here.'
          )}
        </li>
      </ol>
      <div className="text-textColor/60 text-[12px]">
        {t(
          'line_guide_safety',
          'Keep the Channel secret private, like a password. We store it encrypted and only use it for your LINE account.'
        )}
      </div>
    </div>
  );
};
