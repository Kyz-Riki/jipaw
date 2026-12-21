export interface GifItem {
  id: string;
  file_name: string;
  public_url: string;
  slot: number | null;
  created_at?: string;
}

export interface FeedbackState {
  type: 'success' | 'error';
  message: string;
}
