'use client';

import {
  PostComment,
  withProvider,
} from '@gitroom/frontend/components/new-launch/providers/high.order.provider';
import useSWR from 'swr';
import { useIntegration } from '@gitroom/frontend/components/launches/helpers/use.integration';
import { useCustomProviderFunction } from '@gitroom/frontend/components/launches/helpers/use.custom.provider.function';
import { useT } from '@gitroom/react/translation/get.transation.service.client';

const LineSettings = () => {
  const t = useT();
  const { integration } = useIntegration();
  const { get } = useCustomProviderFunction();
  const { data, isLoading } = useSWR<{
    friends: number | null;
    left: number | null;
  }>(
    integration?.id ? `line-audience-${integration.id}` : null,
    () => get('audience'),
    { revalidateOnFocus: false, shouldRetryOnError: false }
  );

  const unknown = isLoading ? '…' : t('line_unknown', 'Not available');
  const friends = data?.friends ?? null;
  const left = data?.left ?? null;

  return (
    <div className="flex flex-col gap-[10px] text-[14px]">
      <div>
        {t(
          'line_send_explanation',
          'This is sent as a message to all friends of your LINE account. Each friend uses 1 message from your LINE plan, and a sent message cannot be edited or taken back.'
        )}
      </div>
      <div className="flex justify-between">
        <span>{t('line_will_use', 'Messages this will use (about)')}</span>
        <strong>{friends?.toLocaleString() ?? unknown}</strong>
      </div>
      <div className="flex justify-between">
        <span>{t('line_left', 'Messages left this month (about)')}</span>
        <strong>{left?.toLocaleString() ?? unknown}</strong>
      </div>
      {friends !== null && left !== null && friends > left && (
        <div role="alert" className="text-red-500">
          {t(
            'line_not_enough',
            'You do not have enough messages left this month, so LINE will probably refuse to send this. Please upgrade your LINE plan first.'
          )}
        </div>
      )}
    </div>
  );
};

export default withProvider({
  comments: false,
  postComment: PostComment.POST,
  minimumCharacters: [],
  SettingsComponent: LineSettings,
  CustomPreviewComponent: undefined,
  dto: undefined,
  maximumCharacters: 5000,
});
