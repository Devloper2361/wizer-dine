'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  ShieldCheck,
  Star,
  AlertCircle,
} from 'lucide-react';
import {
  FEEDBACK_NEGATIVE_TAGS,
  FEEDBACK_POSITIVE_TAGS,
  classifyFeedbackRating,
  normalizeFeedbackThreshold,
} from '@/src/lib/feedbackShield';
import { dataService } from '@/src/services/dataService';
import type { FeedbackRoutingAction, Restaurant } from '@/src/types';

interface FeedbackShieldCardProps {
  restaurant: Pick<
    Restaurant,
    'id' | 'name' | 'primaryColor' | 'feedbackPositiveThreshold' | 'feedbackShieldEnabled'
  >;
  orderId?: string;
  orderToken?: string;
  defaultCustomerName?: string;
  defaultCustomerPhone?: string;
  initialRating?: number;
  feedbackShieldEnabled?: boolean;
  onSubmitted?: (result: {
    feedbackId: string;
    rating: number;
    routingAction: FeedbackRoutingAction;
    comment: string;
    tags: string[];
  }) => void;
}

export function FeedbackShieldCard({
  restaurant,
  orderId = '',
  orderToken,
  defaultCustomerName = '',
  defaultCustomerPhone = '',
  initialRating = 0,
  feedbackShieldEnabled = true,
  onSubmitted,
}: FeedbackShieldCardProps) {
  const [selectedStars, setSelectedStars] = useState<number>(initialRating || 0);
  const [hoverStars, setHoverStars] = useState<number>(0);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [comment, setComment] = useState('');
  const [customerName, setCustomerName] = useState(defaultCustomerName);
  const [customerPhone, setCustomerPhone] = useState(defaultCustomerPhone);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [googleClicked, setGoogleClicked] = useState(false);
  const [result, setResult] = useState<{
    feedbackId: string;
    rating: number;
    routingAction: FeedbackRoutingAction;
    googleReviewUrl: string | null;
    thankYouMessage: string;
  } | null>(null);

  if (!feedbackShieldEnabled || restaurant.feedbackShieldEnabled === false) {
    return null;
  }

  const threshold = normalizeFeedbackThreshold(restaurant.feedbackPositiveThreshold);
  const previewRouting =
    selectedStars >= 1 ? classifyFeedbackRating(selectedStars, threshold) : null;
  const tagOptions =
    previewRouting === 'google_review'
      ? FEEDBACK_POSITIVE_TAGS
      : FEEDBACK_NEGATIVE_TAGS;

  const handleStarSelect = (star: number) => {
    setSelectedStars(star);
    setSelectedTags([]);
    setError('');
  };

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag)
        ? prev.filter((t) => t !== tag)
        : prev.length >= 5
          ? prev
          : [...prev, tag]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedStars < 1 || selectedStars > 5 || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const submitted = await dataService.submitFeedbackShield({
        restaurantId: restaurant.id,
        orderId: orderId || undefined,
        orderToken,
        customerName: customerName.trim() || defaultCustomerName || 'Guest',
        customerPhone: customerPhone.trim() || defaultCustomerPhone || '',
        rating: selectedStars,
        comment: comment.trim(),
        tags: selectedTags,
      });
      setResult(submitted);
      onSubmitted?.({
        feedbackId: submitted.feedbackId,
        rating: submitted.rating,
        routingAction: submitted.routingAction,
        comment: comment.trim(),
        tags: selectedTags,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not submit feedback right now.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleReviewClick = () => {
    if (!result || result.routingAction !== 'google_review') return;
    setGoogleClicked(true);
    void dataService.trackFeedbackGoogleClick(result.feedbackId, restaurant.id);
  };

  if (result) {
    const isPositive = result.routingAction === 'google_review';
    return (
      <div
        data-testid={isPositive ? 'google-review-prompt' : 'private-feedback-sent'}
        className={`rounded-2xl border p-4 text-center space-y-2.5 ${
          isPositive
            ? 'border-emerald-200/80 bg-emerald-50/90'
            : 'border-stone-200/80 bg-stone-50'
        }`}
      >
        <div className="flex items-center justify-center gap-1.5">
          {isPositive ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          ) : (
            <ShieldCheck className="w-4 h-4 text-zinc-700" />
          )}
          <p
            className={`text-xs font-bold ${
              isPositive ? 'text-emerald-950' : 'text-zinc-900'
            }`}
          >
            {isPositive
              ? `Thank you for the ${result.rating}-star rating!`
              : 'Feedback sent privately to our manager'}
          </p>
        </div>

        <p
          className={`text-[11px] leading-relaxed ${
            isPositive ? 'text-emerald-800/90' : 'text-stone-600'
          }`}
        >
          {result.thankYouMessage}
        </p>

        {isPositive && result.googleReviewUrl && (
          <a
            href={result.googleReviewUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={handleGoogleReviewClick}
            data-testid="google-review-link"
            className="w-full h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors shadow-xs"
          >
            {googleClicked ? 'Opened Google Reviews' : 'Share on Google Reviews'}
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        )}
      </div>
    );
  }

  return (
    <div
      data-testid="order-rating-widget"
      className="rounded-2xl border border-stone-200/80 bg-white shadow-[0_2px_12px_rgba(0,0,0,0.04)] p-4 space-y-3"
    >
      <div className="text-center space-y-0.5">
        <h4 className="text-sm font-bold text-zinc-900">How was your experience?</h4>
        <p className="text-[11px] text-stone-500">
          Rate your meal from {restaurant.name}
        </p>
      </div>

      <div
        className="flex items-center justify-center gap-1.5"
        role="radiogroup"
        aria-label="Rate your order from 1 to 5 stars"
      >
        {[1, 2, 3, 4, 5].map((star) => {
          const active = star <= (hoverStars || selectedStars);
          return (
            <button
              key={star}
              type="button"
              role="radio"
              aria-checked={selectedStars === star}
              aria-label={`Rate ${star} ${star === 1 ? 'star' : 'stars'}`}
              data-testid={`rate-star-${star}`}
              onMouseEnter={() => setHoverStars(star)}
              onMouseLeave={() => setHoverStars(0)}
              onClick={() => handleStarSelect(star)}
              className="p-1.5 rounded-xl hover:bg-amber-50 transition-colors"
            >
              <Star
                className={`w-7 h-7 transition-colors ${
                  active ? 'fill-amber-400 text-amber-400' : 'text-stone-300'
                }`}
              />
            </button>
          );
        })}
      </div>

      {previewRouting && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="space-y-3 pt-1"
          data-testid={
            previewRouting === 'private_manager'
              ? 'private-feedback-form'
              : 'positive-feedback-form'
          }
        >
          <p
            className={`text-[11px] font-medium text-center ${
              previewRouting === 'private_manager'
                ? 'text-amber-900 bg-amber-50/80 border border-amber-200/70 rounded-xl px-3 py-2'
                : 'text-emerald-900 bg-emerald-50/80 border border-emerald-200/70 rounded-xl px-3 py-2'
            }`}
          >
            {previewRouting === 'private_manager'
              ? "We're sorry it wasn't perfect. Tell our manager privately what went wrong so we can fix it fast."
              : 'Glad you loved it! Tap what stood out below and leave a quick note.'}
          </p>

          <div className="flex flex-wrap gap-1.5 justify-center">
            {tagOptions.map((tag) => {
              const selected = selectedTags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleTag(tag)}
                  data-testid={`feedback-tag-${tag.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                    selected
                      ? previewRouting === 'private_manager'
                        ? 'bg-zinc-900 text-white border-zinc-900'
                        : 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-zinc-700 border-stone-200 hover:bg-stone-50'
                  }`}
                >
                  {tag}
                </button>
              );
            })}
          </div>

          <textarea
            rows={2}
            maxLength={500}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder={
              previewRouting === 'private_manager'
                ? 'Share details with our manager (packaging, delay, missing item)...'
                : 'Optional note about your favourite dish...'
            }
            data-testid="private-feedback-input"
            className="w-full px-3 py-2 rounded-xl border border-stone-200/80 bg-stone-50/70 text-xs text-zinc-900 placeholder:text-stone-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-zinc-900/10 resize-none"
          />

          {previewRouting === 'private_manager' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                maxLength={80}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Your name (optional)"
                className="h-9 px-3 rounded-xl border border-stone-200/80 bg-stone-50/70 text-xs text-zinc-900 placeholder:text-stone-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
              />
              <input
                type="tel"
                maxLength={15}
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="Phone for callback (optional)"
                className="h-9 px-3 rounded-xl border border-stone-200/80 bg-stone-50/70 text-xs font-mono text-zinc-900 placeholder:text-stone-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
              />
            </div>
          )}

          {error && (
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-rose-700 bg-rose-50 border border-rose-200/80 rounded-xl px-3 py-2">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            data-testid="submit-private-feedback-button"
            className={`w-full h-10 rounded-xl text-white text-xs font-bold transition-colors disabled:opacity-50 ${
              previewRouting === 'private_manager'
                ? 'bg-zinc-900 hover:bg-zinc-800'
                : 'bg-emerald-600 hover:bg-emerald-700'
            }`}
          >
            {submitting
              ? 'Submitting...'
              : previewRouting === 'private_manager'
                ? 'Send Private Feedback'
                : 'Submit Rating'}
          </button>
        </form>
      )}
    </div>
  );
}
