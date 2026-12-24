import { randomUUID } from 'crypto';
import dayjs from 'dayjs';
import sharp from 'sharp';
import { Readable } from 'stream';
import { Integration } from '@prisma/client';
import { AuthService } from '@gitroom/helpers/auth/auth.service';
import { timer } from '@gitroom/helpers/utils/timer';
import { hasExtension } from '@gitroom/helpers/utils/has.extension';
import { makeSecureId } from '@gitroom/nestjs-libraries/services/make.secure.id';
import { Rules } from '@gitroom/nestjs-libraries/chat/rules.description.decorator';
import { Tool } from '@gitroom/nestjs-libraries/integrations/tool.decorator';
import { UploadFactory } from '@gitroom/nestjs-libraries/upload/upload.factory';
import {
  BadBody,
  RefreshToken,
  SocialAbstract,
  ValidityMedia,
} from '@gitroom/nestjs-libraries/integrations/social.abstract';
import {
  AuthTokenDetails,
  MediaContent,
  PostDetails,
  PostResponse,
  SocialProvider,
} from '@gitroom/nestjs-libraries/integrations/social/social.integrations.interface';

const API = 'https://api.line.me';
const MB = 1024 * 1024;
const MAX_MEDIA = 4; // LINE takes 5 messages per send, one of them is the text
const RECONNECT =
  'LINE did not accept the Channel ID and Channel secret, please connect the channel again';

type Credentials = { channelId: string; channelSecret: string };

@Rules(
  'LINE sends the post as a direct message to every friend of the LINE Official Account, and each friend counts towards its monthly message limit. It cannot be edited or taken back. Up to 4 pictures or videos, a video needs a thumbnail, animated GIFs are not supported.'
)
export class LineProvider extends SocialAbstract implements SocialProvider {
  override maxConcurrentJob = 5;
  identifier = 'line';
  name = 'LINE';
  toolTip = 'Sends a message to all friends of a LINE Official Account';
  isBetweenSteps = false;
  scopes = [] as string[];
  editor = 'normal' as const;

  maxLength() {
    return 5000;
  }

  // Pasted values often carry spaces, they are trimmed when used
  async customFields() {
    return [
      {
        key: 'channelId',
        label: 'Channel ID',
        validation: `/^\\s*\\d{6,20}\\s*$/`,
        type: 'text' as const,
      },
      {
        key: 'channelSecret',
        label: 'Channel secret',
        validation: `/^\\s*[a-fA-F0-9]{32}\\s*$/`,
        type: 'password' as const,
      },
    ];
  }

  async generateAuthUrl() {
    const state = makeSecureId(6);
    return { url: state, codeVerifier: makeSecureId(10), state };
  }

  // Nothing to refresh: every call makes its own 15 minute token from the
  // channel's credentials
  async refreshToken(refreshToken: string): Promise<AuthTokenDetails> {
    return {
      refreshToken: '',
      expiresIn: 0,
      accessToken: '',
      id: '',
      name: '',
      picture: '',
      username: '',
    };
  }

  private credentials(integration: Integration): Credentials {
    return JSON.parse(
      AuthService.fixedDecryption(integration.customInstanceDetails!)
    );
  }

  private request(url: string, options: RequestInit = {}) {
    return fetch(url, { ...options, signal: AbortSignal.timeout(30_000) });
  }

  private async getToken({ channelId, channelSecret }: Credentials) {
    const response = await this.request(`${API}/oauth2/v3/token`, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: String(channelId).trim(),
        client_secret: String(channelSecret).trim(),
      }),
    });

    if (response.status === 400 || response.status === 401) {
      throw new RefreshToken('line', await response.text(), '{}', RECONNECT);
    }

    if (!response.ok) {
      throw new Error(`LINE token request failed (${response.status})`);
    }

    return (await response.json()).access_token as string;
  }

  private async read(token: string, path: string) {
    const response = await this.request(`${API}${path}`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!response.ok) {
      throw new Error(`LINE ${path} failed (${response.status})`);
    }

    return response.json();
  }

  async authenticate(params: {
    code: string;
    codeVerifier: string;
    refresh?: string;
  }) {
    try {
      const token = await this.getToken(
        JSON.parse(Buffer.from(params.code, 'base64').toString())
      );
      const { basicId, displayName, pictureUrl } = await this.read(
        token,
        '/v2/bot/info'
      );

      return {
        id: basicId,
        name: displayName,
        username: basicId,
        picture: pictureUrl || '',
        // The credentials are only kept encrypted, in customInstanceDetails
        accessToken: basicId,
        refreshToken: '',
        expiresIn: dayjs().add(100, 'years').unix() - dayjs().unix(),
      };
    } catch (err) {
      return err instanceof RefreshToken
        ? 'LINE did not accept these values, please copy the Channel ID and Channel secret again'
        : 'Could not reach LINE, please try again in a few minutes';
    }
  }

  // What one send costs: shown in the editor before the message is scheduled
  @Tool({
    description:
      'How many friends a message goes to, and how many messages are left this month (null when LINE does not say)',
    dataSchema: [],
  })
  async audience(
    token: string,
    data: any,
    internalId: string,
    integration: Integration
  ): Promise<{ friends: number | null; left: number | null }> {
    const accessToken = await this.getToken(this.credentials(integration));
    // LINE counts friends once a day, in Japan time
    const yesterday = dayjs(Date.now() + 9 * 3600_000 - 24 * 3600_000)
      .toISOString()
      .slice(0, 10)
      .replace(/-/g, '');

    const [followers, quota, usage] = await Promise.all(
      [
        `/v2/bot/insight/followers?date=${yesterday}`,
        '/v2/bot/message/quota',
        '/v2/bot/message/quota/consumption',
      ].map((path) => this.read(accessToken, path).catch(() => undefined))
    );

    return {
      friends:
        followers?.status === 'ready'
          ? Math.max(0, followers.followers - (followers.blocks || 0))
          : null,
      left:
        quota?.type === 'limited' && usage
          ? Math.max(0, quota.value - usage.totalUsage)
          : null,
    };
  }

  override async checkValidity(
    posts: Array<ValidityMedia[]>
  ): Promise<string | true> {
    const media = posts?.[0] || [];
    if (media.length > MAX_MEDIA) {
      return `LINE can send up to ${MAX_MEDIA} pictures or videos in one message`;
    }

    if (media.some((m) => hasExtension(m.path, 'gif'))) {
      return 'LINE does not support GIFs, please use a JPG, a PNG or a video';
    }

    if (media.some((m) => hasExtension(m.path, 'mp4') && !m.thumbnail)) {
      return 'LINE needs a thumbnail for every video, please choose one in the media settings';
    }

    return true;
  }

  // LINE downloads the picture itself and only takes JPG and PNG up to a size:
  // anything else is sent as a smaller JPG copy
  private async picture(
    file: Buffer,
    path: string,
    url: string,
    max: number,
    width: number
  ) {
    const supported = ['jpg', 'jpeg', 'png'].some((e) => hasExtension(path, e));
    if (supported && file.length <= max) {
      return url;
    }

    const buffer = await sharp(file)
      .rotate()
      .resize({ width, height: width, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 80 })
      .toBuffer();

    const uploaded = await UploadFactory.createStorage().uploadFile({
      buffer,
      mimetype: 'image/jpeg',
      size: buffer.length,
      path: '',
      fieldname: '',
      destination: '',
      stream: new Readable(),
      filename: '',
      originalname: '',
      encoding: '',
    });

    return uploaded.path as string;
  }

  private async mediaMessage(media: MediaContent & { url?: string }) {
    // a file on the local storage has its public address in url
    const url = media.path.startsWith('http') ? media.path : media.url || '';

    if (hasExtension(media.path, 'mp4')) {
      if (!media.thumbnail) {
        throw this.rejected('LINE needs a thumbnail for every video');
      }
      // not every storage reports the size
      const size = await this.mediaSize(media.path, 'line').catch(() => 0);
      if (size > 200 * MB) {
        throw this.rejected('LINE takes videos up to 200 MB');
      }
      return {
        type: 'video',
        originalContentUrl: url,
        previewImageUrl: await this.picture(
          await this.readOrFetch(media.thumbnail),
          media.thumbnail,
          media.thumbnail,
          MB,
          1024
        ),
      };
    }

    const file = await this.readOrFetch(media.path);
    return {
      type: 'image',
      originalContentUrl: await this.picture(
        file,
        media.path,
        url,
        10 * MB,
        4096
      ),
      previewImageUrl: await this.picture(file, media.path, url, MB, 1024),
    };
  }

  private rejected(message: string, response = '{}') {
    return new BadBody('line', response, '{}', message);
  }

  async post(
    id: string,
    accessToken: string,
    postDetails: PostDetails[],
    integration: Integration
  ): Promise<PostResponse[]> {
    const [post] = postDetails;
    const messages: object[] = post.message?.trim()
      ? [{ type: 'text', text: post.message }]
      : [];

    for (const media of (post.media || []).slice(0, MAX_MEDIA)) {
      messages.push(await this.mediaMessage(media));
    }

    const token = await this.getToken(this.credentials(integration));

    return [
      {
        id: post.id,
        postId: await this.broadcast(token, messages),
        // A broadcast has no public page, this one opens the account in LINE
        releaseURL: `https://line.me/R/ti/p/${encodeURIComponent(id)}`,
        status: 'success',
      },
    ];
  }

  // The message goes to every friend and is paid for, so it must never go out
  // twice: all attempts share one retry key, which LINE accepts only once. When
  // no attempt gets an answer the post fails as BadBody, the one error the
  // workflow never publishes again.
  private async broadcast(token: string, messages: object[]) {
    const retryKey = randomUUID();
    let unanswered = false;

    for (let attempt = 0; attempt < 4; attempt++) {
      if (attempt) {
        await timer(5000);
      }

      let response: Response;
      try {
        response = await this.request(`${API}/v2/bot/message/broadcast`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
            'X-Line-Retry-Key': retryKey,
          },
          body: JSON.stringify({ messages }),
        });
      } catch (err) {
        unanswered = true;
        continue;
      }

      if (response.ok) {
        return response.headers.get('x-line-request-id') || retryKey;
      }

      if (response.status === 409) {
        return response.headers.get('x-line-accepted-request-id') || retryKey;
      }

      if (response.status >= 500) {
        unanswered = true;
        continue;
      }

      const body = await response.text().catch(() => '{}');
      if (response.status === 401) {
        throw new RefreshToken('line', body, '{}', RECONNECT);
      }

      if (body.includes('monthly limit')) {
        throw this.rejected(
          'This LINE account has no messages left this month, please upgrade its LINE plan or wait until next month',
          body
        );
      }

      if (response.status !== 429) {
        throw this.rejected('LINE rejected the message', body);
      }
    }

    throw this.rejected(
      unanswered
        ? 'LINE did not confirm the message, please check your LINE account before sending it again'
        : 'LINE is receiving too many messages from this account, please try again later'
    );
  }
}
