"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getStore } from "@/lib/db";
import { actionError, getSessionSnapshot, requireUser } from "@/lib/session";
import type { FavoriteGenreRecord, ProfileRecord } from "@/lib/db/types";
import type { MediaType } from "@/types/media";

const watchlistSchema = z.object({
  mediaType: z.enum(["movie", "tv"]),
  tmdbId: z.number().int().positive(),
  title: z.string().trim().min(1).max(300),
  posterPath: z.string().nullable(),
  backdropPath: z.string().nullable().optional(),
  releaseYear: z.number().int().nullable().optional(),
  rating: z.number().min(0).max(10).optional(),
  genreIds: z.array(z.number().int().positive()).max(30).optional(),
});

const movieWatchedSchema = z.object({
  movieId: z.number().int().positive(),
  title: z.string().trim().min(1).max(300),
  posterPath: z.string().nullable(),
  backdropPath: z.string().nullable().optional(),
  releaseYear: z.number().int().nullable().optional(),
  runtime: z.number().int().nullable().optional(),
  genreIds: z.array(z.number().int().positive()).max(30).optional(),
});

const episodeWatchedSchema = z.object({
  showId: z.number().int().positive(),
  seasonNumber: z.number().int().min(0),
  episodeNumber: z.number().int().min(1),
  episodeTitle: z.string().trim().min(1).max(300),
  showTitle: z.string().trim().min(1).max(300),
  stillPath: z.string().nullable().optional(),
  runtime: z.number().int().nullable().optional(),
});

const profileSchema = z.object({
  username: z.string().trim().min(3).max(24),
  displayName: z.string().trim().min(1).max(50),
  bio: z.string().trim().max(300),
  avatarUrl: z.string().url().nullable(),
});

export type LibraryActionResult =
  | { ok: true; added?: boolean; watched?: boolean; profile?: ProfileRecord; message?: string }
  | { ok: false; error: string };

export async function toggleWatchlistAction(input: z.input<typeof watchlistSchema>): Promise<LibraryActionResult> {
  try {
    const user = await requireUser();
    const parsed = watchlistSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Invalid title." };
    const res = await getStore().toggleWatchlist(user.id, parsed.data);
    if (!res.ok) return { ok: false, error: res.message };
    revalidatePath("/watchlist");
    revalidatePath("/");
    return { ok: true, added: res.added };
  } catch (err) {
    return actionError(err);
  }
}

export async function setMovieWatchedAction(
  input: z.input<typeof movieWatchedSchema>,
  watched: boolean,
): Promise<LibraryActionResult> {
  try {
    const user = await requireUser();
    const parsed = movieWatchedSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Invalid movie." };
    const res = await getStore().setMovieWatched(user.id, parsed.data, watched);
    if (!res.ok) return { ok: false, error: res.message };
    revalidatePath("/profile");
    return { ok: true, watched: res.watched };
  } catch (err) {
    return actionError(err);
  }
}

export async function setEpisodeWatchedAction(
  input: z.input<typeof episodeWatchedSchema>,
  watched: boolean,
): Promise<LibraryActionResult> {
  try {
    const user = await requireUser();
    const parsed = episodeWatchedSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Invalid episode." };
    const res = await getStore().setEpisodeWatched(user.id, parsed.data, watched);
    if (!res.ok) return { ok: false, error: res.message };
    revalidatePath("/profile");
    return { ok: true, watched: res.watched };
  } catch (err) {
    return actionError(err);
  }
}

export async function updateProfileAction(input: z.input<typeof profileSchema>): Promise<LibraryActionResult> {
  try {
    const user = await requireUser();
    const parsed = profileSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Check your username (3–24 lowercase letters/numbers/underscores), display name, bio and avatar URL." };
    const res = await getStore().updateProfile(user.id, parsed.data);
    if (!res.ok) return { ok: false, error: res.message };
    const snapshot = await getSessionSnapshot();
    revalidatePath("/", "layout");
    return { ok: true, profile: snapshot.profile ?? res.profile, message: "Profile saved." };
  } catch (err) {
    return actionError(err);
  }
}

export async function setFavoriteGenresAction(genres: FavoriteGenreRecord[]): Promise<LibraryActionResult> {
  try {
    const user = await requireUser();
    if (!Array.isArray(genres) || genres.length > 24) return { ok: false, error: "Select up to 24 favorite genres." };
    const res = await getStore().setFavoriteGenres(user.id, genres);
    if (!res.ok) return { ok: false, error: res.message };
    revalidatePath("/");
    return { ok: true, message: "Favorite genres saved." };
  } catch (err) {
    return actionError(err);
  }
}

export async function clearHistoryAction(): Promise<LibraryActionResult> {
  try {
    const user = await requireUser();
    const res = await getStore().clearHistory(user.id);
    if (!res.ok) return { ok: false, error: res.message };
    revalidatePath("/profile");
    return { ok: true, message: "Viewing history cleared." };
  } catch (err) {
    return actionError(err);
  }
}

export async function removeContinueWatchingAction(
  mediaType: MediaType,
  tmdbId: number,
  seasonNumber?: number | null,
  episodeNumber?: number | null,
): Promise<LibraryActionResult> {
  try {
    const user = await requireUser();
    const res = await getStore().removeContinueWatching(user.id, mediaType, tmdbId, seasonNumber, episodeNumber);
    if (!res.ok) return { ok: false, error: res.message };
    revalidatePath("/");
    return { ok: true };
  } catch (err) {
    return actionError(err);
  }
}

export async function removeWatchlistAction(mediaType: MediaType, tmdbId: number): Promise<LibraryActionResult> {
  try {
    const user = await requireUser();
    const res = await getStore().removeWatchlist(user.id, mediaType, tmdbId);
    if (!res.ok) return { ok: false, error: res.message };
    revalidatePath("/watchlist");
    return { ok: true };
  } catch (err) {
    return actionError(err);
  }
}

export async function submitReportAction(input: {
  providerId?: string | null;
  mediaType?: string | null;
  tmdbId?: number | null;
  title?: string | null;
  category: string;
  message: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const snapshot = await getSessionSnapshot();
    const res = await getStore().createReport({ ...input, userId: snapshot.user?.id ?? null });
    if (!res.ok) return { ok: false, error: res.message };
    return { ok: true };
  } catch (err) {
    return actionError(err);
  }
}
