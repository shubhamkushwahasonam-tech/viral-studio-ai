import { StatusBar } from 'expo-status-bar';
import { AVPlaybackStatus, ResizeMode, Video } from 'expo-av';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Linking,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

const moods = [
  { id: 'love', label: 'Love', icon: '♥' },
  { id: 'sad', label: 'Sad', icon: '☁' },
  { id: 'funny', label: 'Funny', icon: '☺' },
  { id: 'motivation', label: 'Motivation', icon: '▲' },
  { id: 'viral', label: 'Viral', icon: '◆' },
] as const;

type MoodId = (typeof moods)[number]['id'];

type Asset = ImagePicker.ImagePickerAsset;

const API_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:8082';

const templates: Record<MoodId, { title: string; description: string; tags: string[] }> = {
  love: {
    title: 'Dil Ko Chhoo Lene Wali Love Story ❤️',
    description: 'Is special pal ko dekho aur apna pyar in captions mein batayein.\n\nAapko video kaisi lagi? Comment mein batao.\n\nLike, Share aur Subscribe zaroor karein.',
    tags: ['love story', 'romantic video', 'heart touching', 'pyaar', 'short video', 'viral'],
  },
  sad: {
    title: 'Aankhen Nam Kar Dega Ye Emotional Pal 😔',
    description: 'Kabhi-kabhi ek pal hazaaron yaadon ko zinda kar deta hai.\n\nAgar aapko video emotional laga, comment mein apni story share karein.\n\nLike aur Subscribe zaroor karein.',
    tags: ['emotional', 'sad story', 'heart touching', 'broken heart', 'reels', 'viral'],
  },
  funny: {
    title: 'Ye Scene Dekhkar Hasi Rok Pana Mushkil 😂',
    description: 'Funny moment miss mat karna! Hansi control ho gayi to family aur friends ke saath share karo.\n\nAapka favorite part comment mein batayein.',
    tags: ['funny', 'comedy', 'hilarious', 'funny video', 'entertainment', 'viral'],
  },
  motivation: {
    title: 'Success Ka Raaz Is One Minute Mein 🔥',
    description: 'Aaj ek decision badal sakta hai aapki poori life.\n\nMotivated feel hua to like aur share karein aur daily motivation ke liye subscribe karein.',
    tags: ['motivation', 'success', 'inspiration', 'mindset', 'growth', 'viral'],
  },
  viral: {
    title: 'Abhi Dekho – Ye Video Sabko Pasand Aayega 🔥',
    description: 'Ye short video dekhkar reaction zaroor batana.\n\nBest moment kisi ko bhejna ho to share karo aur new updates ke liye subscribe karo.',
    tags: ['trending', 'viral video', 'shorts', 'must watch', 'entertainment', 'india'],
  },
};

export default function App() {
  const [videoUri, setVideoUri] = useState<string | null>(null);
  const [asset, setAsset] = useState<Asset | null>(null);
  const [videoName, setVideoName] = useState('No video selected');
  const [mood, setMood] = useState<MoodId>('viral');
  const [topic, setTopic] = useState('');
  const [playing, setPlaying] = useState(false);
  const [filter, setFilter] = useState('cinematic');
  const [busy, setBusy] = useState('');
  const [status, setStatus] = useState({ openRouter: false, youtube: false, youtubeConnected: false, instagram: false });
  const [editedTitle, setEditedTitle] = useState('');
  const [editedDescription, setEditedDescription] = useState('');
  const [editedTags, setEditedTags] = useState('');

  const generated = useMemo(() => {
    const base = templates[mood];
    const cleanTopic = topic.trim();
    return {
      title: cleanTopic
        ? `${cleanTopic} – ${base.title}`
        : base.title,
      description: cleanTopic
        ? `${cleanTopic}\n\n${base.description}`
        : base.description,
      tags: cleanTopic
        ? [cleanTopic.toLowerCase(), ...base.tags]
        : base.tags,
    };
  }, [mood, topic]);

  useEffect(() => {
    fetch(`${API_URL}/api/status`)
      .then(response => response.json())
      .then(setStatus)
      .catch(() => {});
  }, []);

  useEffect(() => {
    setEditedTitle(generated.title);
    setEditedDescription(generated.description);
    setEditedTags(generated.tags.join(', '));
  }, [generated]);

  async function chooseVideo() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permission needed', 'Video choose karne ke liye gallery access dein.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['videos'],
      quality: 1,
      allowsEditing: false,
    });

    if (!result.canceled && result.assets[0]) {
      const asset = result.assets[0];
      setAsset(asset);
      setVideoUri(asset.uri);
      setVideoName(asset.fileName || 'Selected video');
      setPlaying(false);
    }
  }

  async function sharePost() {
    await Share.share({
      title: 'Viral Studio - YouTube details',
      message: `TITLE\n${generated.title}\n\nDESCRIPTION\n${generated.description}\n\nTAGS\n${generated.tags.join(', ')}`,
    });
  }

  function openYouTubeStudio() {
    Linking.openURL('https://studio.youtube.com');
  }

  async function generateWithAI() {
    setBusy('Generating...');
    try {
      const response = await fetch(`${API_URL}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mood, topic }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'AI generation failed');
      setEditedTitle(data.title);
      setEditedDescription(data.description);
      setEditedTags(Array(data.tags?.length ? data.tags : []).join(', '));
    } catch (error) {
      Alert.alert('AI unavailable', error instanceof Error ? error.message : 'Check server configuration.');
    } finally {
      setBusy('');
    }
  }

  async function renderVideo() {
    if (!asset) {
      Alert.alert('Video needed', 'Pehle gallery se video choose karein.');
      return;
    }
    setBusy('Rendering...');
    try {
      const form = new FormData();
      form.append('mood', mood);
      form.append('filter', filter);
      if (typeof window !== 'undefined' && window.location) {
        const blob = await fetch(asset.uri).then(response => response.blob());
        form.append('video', blob, asset.fileName || 'video.mp4');
      } else {
        form.append('video', {
          uri: asset.uri,
          name: asset.fileName || 'video.mp4',
          type: asset.mimeType || 'video/mp4',
        } as any);
      }

      const response = await fetch(`${API_URL}/api/render`, { method: 'POST', body: form });
      if (!response.ok) throw new Error((await response.json()).error || 'Render failed');
      const blob = await response.blob();
      await Share.share({
        title: 'Edited video',
        message: 'Video rendering complete. Downloaded/rendered file is ready.',
      });
      if (typeof window !== 'undefined' && window.location) {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `viral-${mood}.mp4`;
        link.click();
        URL.revokeObjectURL(url);
      }
    } catch (error) {
      Alert.alert('Render failed', error instanceof Error ? error.message : 'Try again.');
    } finally {
      setBusy('');
    }
  }

  async function uploadToYouTube() {
    if (!status.youtube) {
      Alert.alert('YouTube setup missing', 'YOUTUBE_CLIENT_ID aur YOUTUBE_CLIENT_SECRET .env mein add karein.');
      return;
    }
    if (!status.youtubeConnected) {
      Linking.openURL(`${API_URL}/api/youtube/auth`);
      return;
    }
    if (!asset) {
      Alert.alert('Video needed', 'Pehle video aur render settings choose karein.');
      return;
    }

    setBusy('Uploading...');
    try {
      const form = new FormData();
      form.append('title', editedTitle);
      form.append('description', editedDescription);
      form.append('tags', JSON.stringify(editedTags.split(',').map(tag => tag.trim()).filter(Boolean)));
      form.append('privacyStatus', 'private');
      if (typeof window !== 'undefined' && window.location) {
        form.append('video', await fetch(asset.uri).then(response => response.blob()), asset.fileName || 'video.mp4');
      } else {
        form.append('video', {
          uri: asset.uri,
          name: asset.fileName || 'video.mp4',
          type: asset.mimeType || 'video/mp4',
        } as any);
      }
      const response = await fetch(`${API_URL}/api/youtube/upload`, { method: 'POST', body: form });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'YouTube upload failed');
      Alert.alert('Uploaded', data.url);
    } catch (error) {
      Alert.alert('Upload failed', error instanceof Error ? error.message : 'Try again.');
    } finally {
      setBusy('');
    }
  }

  function onPlaybackStatus(status: AVPlaybackStatus) {
    if (status.isLoaded) setPlaying(status.isPlaying);
  }

  return (
    <View style={styles.page}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <View>
          <Text style={styles.brand}>Viral Studio</Text>
          <Text style={styles.subtitle}>AI SHORTS CREATOR</Text>
        </View>
        <Pressable style={styles.youtubeButton} onPress={openYouTubeStudio}>
          <Text style={styles.youtubeButtonText}>YouTube</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.sectionTitle}>1. Upload Video</Text>
        <Pressable style={styles.uploadCard} onPress={chooseVideo}>
          {videoUri ? (
            <Video
              source={{ uri: videoUri }}
              style={styles.preview}
              useNativeControls
              resizeMode={ResizeMode.CONTAIN}
              isLooping
              onPlaybackStatusUpdate={onPlaybackStatus}
            />
          ) : (
            <View style={styles.uploadEmpty}>
              <Text style={styles.uploadIcon}>+</Text>
              <Text style={styles.uploadMain}>Choose video</Text>
              <Text style={styles.uploadHint}>MP4, MOV or phone gallery</Text>
            </View>
          )}
        </Pressable>
        <Text style={styles.fileName}>{videoName}</Text>

        <Text style={styles.sectionTitle}>2. Choose Mood</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.moods}>
          {moods.map((item) => (
            <Pressable
              key={item.id}
              onPress={() => setMood(item.id)}
              style={[styles.mood, mood === item.id && styles.moodActive]}
            >
              <Text style={[styles.moodIcon, mood === item.id && styles.moodIconActive]}>{item.icon}</Text>
              <Text style={[styles.moodLabel, mood === item.id && styles.moodLabelActive]}>{item.label}</Text>
            </Pressable>
          ))}
        </ScrollView>

        <Text style={styles.sectionTitle}>3. Video Topic</Text>
        <TextInput
          value={topic}
          onChangeText={setTopic}
          placeholder="Example: friendship, cricket, birthday..."
          placeholderTextColor="#777"
          style={styles.topicInput}
        />

        <View style={styles.actionRow}>
          <Pressable style={styles.aiButton} onPress={generateWithAI}>
            <Text style={styles.aiButtonText}>{busy === 'Generating...' ? 'Generating...' : 'Generate with AI'}</Text>
          </Pressable>
        </View>

        <Text style={styles.sectionTitle}>4. Filter</Text>
        <View style={styles.filters}>
          {['cinematic', 'warm', 'cool', 'sad', 'punchy'].map(item => (
            <Pressable
              key={item}
              style={[styles.filterChip, filter === item && styles.filterChipActive]}
              onPress={() => setFilter(item)}
            >
              <Text style={[styles.filterText, filter === item && styles.filterTextActive]}>{item}</Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.resultHeader}>
          <Text style={styles.sectionTitle}>YouTube Package</Text>
          <Pressable onPress={sharePost} style={styles.shareButton}>
            <Text style={styles.shareText}>Share</Text>
          </Pressable>
        </View>

        <View style={styles.resultCard}>
          <Text style={styles.fieldLabel}>TITLE</Text>
          <TextInput
            value={editedTitle}
            onChangeText={setEditedTitle}
            style={styles.resultText}
            multiline
          />

          <Text style={styles.fieldLabel}>DESCRIPTION</Text>
          <TextInput
            value={editedDescription}
            onChangeText={setEditedDescription}
            style={[styles.resultText, styles.descriptionText]}
            multiline
          />

          <Text style={styles.fieldLabel}>TAGS</Text>
          <TextInput
            value={editedTags}
            onChangeText={setEditedTags}
            style={styles.tagInput}
            placeholder="tag 1, tag 2, tag 3"
            placeholderTextColor="#777"
          />
        </View>

        <Pressable style={[styles.primaryButton, !videoUri && styles.primaryButtonDisabled]} onPress={renderVideo}>
          <Text style={styles.primaryButtonText}>{busy === 'Rendering...' ? 'Rendering...' : 'AI Edit & Download'}</Text>
        </Pressable>
        <Pressable style={styles.youtubeUploadButton} onPress={uploadToYouTube}>
          <Text style={styles.youtubeUploadText}>{busy === 'Uploading...' ? 'Uploading...' : 'Upload to YouTube'}</Text>
        </Pressable>
        <Text style={styles.notice}>
          YouTube/AI status: {status.openRouter ? 'AI ready' : 'AI key missing'} · {status.youtubeConnected ? 'YouTube connected' : 'YouTube not connected'}
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#0b0b0f' },
  header: {
    paddingHorizontal: 20,
    paddingTop: 52,
    paddingBottom: 16,
    backgroundColor: '#111116',
    borderBottomWidth: 1,
    borderBottomColor: '#24242d',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brand: { color: '#fff', fontSize: 22, fontWeight: '800', letterSpacing: 0.2 },
  subtitle: { color: '#a7a7af', fontSize: 11, fontWeight: '700', marginTop: 3, letterSpacing: 1.8 },
  youtubeButton: {
    backgroundColor: '#ed1b24',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  youtubeButtonText: { color: '#fff', fontWeight: '800', fontSize: 12 },
  content: { paddingHorizontal: 16, paddingTop: 18, paddingBottom: 40 },
  sectionTitle: { color: '#fff', fontSize: 16, fontWeight: '800', marginBottom: 10 },
  uploadCard: {
    height: 210,
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#353541',
    backgroundColor: '#15151c',
  },
  uploadEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  uploadIcon: { color: '#ff4057', fontSize: 38, lineHeight: 42, fontWeight: '300' },
  uploadMain: { color: '#fff', fontSize: 17, fontWeight: '800', marginTop: 4 },
  uploadHint: { color: '#85858f', fontSize: 12, marginTop: 5 },
  preview: { width: '100%', height: '100%' },
  fileName: { color: '#9797a1', fontSize: 12, marginTop: 7, marginBottom: 18 },
  moods: { paddingRight: 16, marginBottom: 20 },
  mood: {
    width: 82,
    height: 78,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#303039',
    backgroundColor: '#15151c',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 9,
  },
  moodActive: { borderColor: '#ff4057', backgroundColor: '#2b151a' },
  moodIcon: { color: '#aaaab3', fontSize: 22, fontWeight: '800' },
  moodIconActive: { color: '#ff4057' },
  moodLabel: { color: '#aaaab3', fontSize: 12, fontWeight: '700', marginTop: 7 },
  moodLabelActive: { color: '#fff' },
  topicInput: {
    backgroundColor: '#15151c',
    color: '#fff',
    borderWidth: 1,
    borderColor: '#303039',
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 52,
    marginBottom: 20,
  },
  actionRow: { marginBottom: 18 },
  aiButton: {
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#ff4057',
    alignItems: 'center',
    justifyContent: 'center',
  },
  aiButtonText: { color: '#ff4057', fontSize: 14, fontWeight: '900' },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 18 },
  filterChip: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#303039',
    backgroundColor: '#15151c',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  filterChipActive: { borderColor: '#ff4057', backgroundColor: '#2b151a' },
  filterText: { color: '#aaaab3', fontSize: 12, textTransform: 'capitalize' },
  filterTextActive: { color: '#fff', fontWeight: '800' },
  resultHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  shareButton: { borderWidth: 1, borderColor: '#ff4057', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6, marginBottom: 10 },
  shareText: { color: '#ff4057', fontWeight: '800', fontSize: 12 },
  resultCard: {
    backgroundColor: '#15151c',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#303039',
    padding: 14,
  },
  fieldLabel: { color: '#ff4057', fontSize: 10, fontWeight: '900', letterSpacing: 1.2, marginBottom: 6, marginTop: 6 },
  resultText: { color: '#fff', fontSize: 15, lineHeight: 21, fontWeight: '700', padding: 0 },
  descriptionText: { fontWeight: '400', minHeight: 72 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  tagInput: {
    color: '#fff',
    backgroundColor: '#202027',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  tag: { backgroundColor: '#292932', borderRadius: 14, paddingHorizontal: 9, paddingVertical: 6, marginBottom: 5 },
  tagText: { color: '#d7d7dc', fontSize: 11 },
  primaryButton: {
    height: 54,
    borderRadius: 16,
    backgroundColor: '#ff4057',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 18,
  },
  primaryButtonDisabled: { opacity: 0.75 },
  primaryButtonText: { color: '#fff', fontSize: 16, fontWeight: '900' },
  youtubeUploadButton: {
    height: 54,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#ed1b24',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
  youtubeUploadText: { color: '#fff', fontSize: 16, fontWeight: '900' },
  notice: { color: '#777782', textAlign: 'center', fontSize: 11, lineHeight: 16, marginTop: 12 },
});
