import { gget as rawGet, gpost as rawPost, pageId } from "./graph";

// Todas las llamadas de Facebook van con el token de la página.
const gget = (path: string, params: Record<string, any> = {}) => rawGet(path, params, { asPage: true });
const gpost = (path: string, params: Record<string, any> = {}) => rawPost(path, params, { asPage: true });

// Herramientas de la página de Facebook "Clínica mas Life". Usan el mismo token
// de página (IG_ACCESS_TOKEN) que Instagram. Permisos que necesita ese token:
// pages_read_engagement, pages_manage_posts, pages_manage_engagement,
// pages_messaging y read_insights.

/** Convierte una fecha ISO en segundos Unix para publicaciones programadas (10 min a 30 días). */
function scheduleTime(iso?: string): number | undefined {
  if (!iso) return undefined;
  const t = Date.parse(iso);
  if (isNaN(t)) throw new Error("Fecha inválida");
  const diff = t - Date.now();
  if (diff < 10 * 60_000 || diff > 30 * 24 * 3600_000) {
    throw new Error("Facebook programa entre 10 minutos y 30 días hacia adelante");
  }
  return Math.floor(t / 1000);
}

function scheduled(iso?: string) {
  const when = scheduleTime(iso);
  return when ? { published: false, scheduled_publish_time: when } : {};
}

// ---------- Lectura ----------

export const getPage = () =>
  gget(`/${pageId()}`, {
    fields: "id,name,username,about,category,link,fan_count,followers_count,website",
  });

export const listPosts = (limit = 10) =>
  gget(`/${pageId()}/posts`, {
    fields:
      "id,message,created_time,permalink_url,shares,reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0)",
    limit,
  });

export const listScheduledPosts = () =>
  gget(`/${pageId()}/scheduled_posts`, { fields: "id,message,scheduled_publish_time,created_time" });

export const pageInsights = (o: { metrics: string; period: string; since?: number; until?: number }) =>
  gget(`/${pageId()}/insights`, { metric: o.metrics, period: o.period, since: o.since, until: o.until });

export const postInsights = (postId: string, metrics: string) =>
  gget(`/${postId}/insights`, { metric: metrics });

// ---------- Publicar ----------

export const publishText = (o: { message: string; link?: string; publishAt?: string }) =>
  gpost(`/${pageId()}/feed`, { message: o.message, link: o.link, ...scheduled(o.publishAt) });

export const publishPhoto = (o: { imageUrl: string; caption?: string; publishAt?: string }) =>
  gpost(`/${pageId()}/photos`, { url: o.imageUrl, caption: o.caption, ...scheduled(o.publishAt) });

export const publishVideo = (o: { videoUrl: string; description?: string; title?: string; publishAt?: string }) =>
  gpost(`/${pageId()}/videos`, {
    file_url: o.videoUrl,
    description: o.description,
    title: o.title,
    ...scheduled(o.publishAt),
  });

// ---------- Comentarios ----------

export const listComments = (objectId: string, limit = 50) =>
  gget(`/${objectId}/comments`, {
    fields: "id,message,from,created_time,like_count,comment_count,is_hidden",
    filter: "stream",
    limit,
  });

export const replyToComment = (commentId: string, message: string) =>
  gpost(`/${commentId}/comments`, { message });

export const setCommentHidden = (commentId: string, hide: boolean) =>
  gpost(`/${commentId}`, { is_hidden: hide });

/** Mensaje privado por Messenger a quien comentó (una vez por comentario, dentro de 7 días). */
export const privateReply = (commentId: string, text: string) =>
  gpost(`/${pageId()}/messages`, { recipient: { comment_id: commentId }, message: { text } });

// ---------- Messenger ----------

export const listConversations = (limit = 10) =>
  gget(`/${pageId()}/conversations`, {
    platform: "messenger",
    fields: "id,updated_time,participants,messages.limit(5){message,from,created_time}",
    limit,
  });

/** Respuesta por Messenger. Solo dentro de las 24 h desde el último mensaje de la persona. */
export const sendMessage = (psid: string, text: string) =>
  gpost(`/${pageId()}/messages`, {
    recipient: { id: psid },
    messaging_type: "RESPONSE",
    message: { text },
  });
