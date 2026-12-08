'use client';

import { useEffect, useState } from 'react';
import {
  Box,
  Button,
  HStack,
  Spinner,
  Text,
  VStack,
  Badge,
} from '@chakra-ui/react';
import Link from 'next/link';
import { IconArrowLeft, IconCheck, IconDownload, IconExternalLink } from '@tabler/icons-react';
import { formatDistanceToNow } from 'date-fns';
import type { LibraryItem } from '@mixtape/core/types/collectionTypes';
import { useSourceFileContent } from '@mixtape/api/hooks';
import { axiosInstance } from '@mixtape/api/lib/axiosInstance';
import { useWritingPiece } from '@mixtape/api/hooks/useWriting';
import { TipTapRenderer } from '@components/tiptap/TipTapRenderer';
import type { TipTapDocument } from '@components/tiptap/TipTapRenderer';
import { PdfDocumentViewer } from './PdfDocumentViewer';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

interface CollectionItemReaderProps {
  item: LibraryItem;
  onBack: () => void;
  groupSlug?: string;
}

type SourceFileLikeContent = {
  id?: string;
  filename?: string;
} | null;

function getSourceFileContent(item: LibraryItem): SourceFileLikeContent {
  return ((item as { content?: SourceFileLikeContent }).content ?? null);
}

function getSourceFileTitle(item: LibraryItem) {
  return 'title' in item ? item.title : '';
}

function getDisplayName(item: LibraryItem) {
  if (item.content_type === 'writing_piece') {
    return item.content.title;
  }

  return getSourceFileContent(item)?.filename || getSourceFileTitle(item) || 'Untitled file';
}

function getFilenameExtension(filename: string) {
  return filename.split('.').pop()?.toLowerCase() || '';
}

function isMarkdownLike(filename: string) {
  const ext = getFilenameExtension(filename);
  return ['md', 'markdown', 'txt', 'text'].includes(ext);
}

function isPdf(filename: string) {
  return getFilenameExtension(filename) === 'pdf';
}

function isWordDoc(filename: string) {
  const ext = getFilenameExtension(filename);
  return ext === 'doc' || ext === 'docx';
}

async function downloadSourceFile(sourceFileId: string, filename: string) {
  const response = await axiosInstance.get(
    `/api/stackroom/source-files/${sourceFileId}/download`,
    { responseType: 'blob' }
  );
  const url = URL.createObjectURL(response.data);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

async function openSourceFileInTab(sourceFileId: string, filename: string) {
  const response = await axiosInstance.get(
    `/api/stackroom/source-files/${sourceFileId}/download`,
    { responseType: 'blob' }
  );
  // Markdown/text downloads often come back with a generic or octet-stream
  // content type, which makes the browser hand the blob to an external
  // document-management helper instead of rendering it. Re-tag plain-text
  // files as text/plain so "Open original" opens inline in a new tab.
  const blob = isMarkdownLike(filename)
    ? new Blob([response.data], { type: 'text/plain;charset=utf-8' })
    : response.data;
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank');
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Markdown/plain-text files are already readable as-is — fetch the raw bytes
 * directly instead of waiting on the server-side extraction pipeline, which
 * can fail or stall indefinitely for these formats (they need no extraction).
 */
function useRawTextContent(sourceFileId: string | null, enabled: boolean) {
  const [text, setText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!enabled || !sourceFileId) return;
    let cancelled = false;
    setIsLoading(true);
    setError(null);
    axiosInstance
      .get(`/api/stackroom/source-files/${sourceFileId}/download`, { responseType: 'text' })
      .then((response) => {
        if (!cancelled) setText(typeof response.data === 'string' ? response.data : '');
      })
      .catch((err) => {
        if (!cancelled) setError(err as Error);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sourceFileId, enabled]);

  return { text, isLoading, error };
}

function SourceFileReader({ item, onBack }: { item: LibraryItem; onBack: () => void }) {
  const sourceFileId = getSourceFileContent(item)?.id || null;
  const filename = getDisplayName(item);
  const previewUrl = sourceFileId
    ? `/api/stackroom/source-files/${sourceFileId}/preview.pdf`
    : '';

  const markdownLike = isMarkdownLike(filename);
  const pdfFile = isPdf(filename);
  const wordDoc = isWordDoc(filename);
  const previewableDocument = pdfFile || wordDoc;

  // Markdown/plain text needs no server-side extraction — read it straight from
  // the source file instead of the extraction pipeline (which can fail or stall
  // on these formats even though the text is already perfectly readable).
  const extracted = useSourceFileContent(markdownLike ? null : sourceFileId);
  const raw = useRawTextContent(sourceFileId, markdownLike);
  const text = markdownLike ? raw.text : extracted.text;
  const isLoading = markdownLike ? raw.isLoading : extracted.isLoading;
  const error = markdownLike ? raw.error : extracted.error;
  const ingestionStatus = markdownLike ? null : extracted.ingestionStatus;

  return (
    <VStack align="stretch" gap={0}>
      <Box pb={5}>
        <HStack justify="space-between" align="center" flexWrap="wrap" gap={3}>
          <Button
            variant="ghost"
            size="sm"
            onClick={onBack}
            color="theme.textSecondary"
            px={0}
            _hover={{ color: 'theme.text' }}
          >
            <IconArrowLeft size={14} />
            <Text ml={1} fontFamily="mono" fontSize="11px" letterSpacing="0.1em" textTransform="uppercase">
              Back to collection
            </Text>
          </Button>

          {sourceFileId && (
            <HStack gap={2}>
              <Button
                variant="ghost"
                size="sm"
                color="theme.textSecondary"
                _hover={{ color: 'theme.text' }}
                onClick={() => openSourceFileInTab(sourceFileId, filename)}
              >
                <IconExternalLink size={14} />
                <Text ml={1}>Open original</Text>
              </Button>
              <Button
                variant="ghost"
                size="sm"
                color="theme.textSecondary"
                _hover={{ color: 'theme.text' }}
                onClick={() => downloadSourceFile(sourceFileId, filename)}
              >
                <IconDownload size={14} />
                <Text ml={1}>Download original</Text>
              </Button>
            </HStack>
          )}
        </HStack>
      </Box>

      <Box pb={6} mb={6} borderBottom="1px solid" borderColor="theme.border">
        <Text fontFamily="heading" fontSize={{ base: '2xl', md: '3xl' }} lineHeight="1.1" letterSpacing="-0.02em" color="theme.text" mb={3}>
          {filename}
        </Text>
        <HStack gap={2} flexWrap="wrap">
          <Badge colorPalette="blue" variant="subtle">
            {markdownLike ? 'Markdown' : pdfFile ? 'PDF' : wordDoc ? 'Word document' : 'Document'}
          </Badge>
          {pdfFile && (
            <Badge colorPalette="gray" variant="outline">
              Original PDF
            </Badge>
          )}
          {wordDoc && (
            <Badge colorPalette="gray" variant="outline">
              PDF preview
            </Badge>
          )}
        </HStack>
      </Box>

      {previewableDocument && sourceFileId ? (
        <Box maxW="960px">
          <PdfDocumentViewer
            filename={filename}
            sourceFileId={sourceFileId}
            downloadUrl={wordDoc ? previewUrl : undefined}
          />
        </Box>
      ) : isLoading ? (
        <Box py={16} textAlign="center">
          <Spinner size="lg" color="theme.accent" />
          <Text mt={4} color="theme.textSecondary">Loading document…</Text>
        </Box>
      ) : error ? (
        <Box py={12}>
          <Text color="red.500" mb={3}>This document could not be loaded.</Text>
          <Text color="theme.textSecondary" fontSize="sm">
            {error.message}
          </Text>
        </Box>
      ) : ingestionStatus && ingestionStatus !== 'complete' ? (
        <Box py={12}>
          <Text color="theme.text" mb={3}>
            {ingestionStatus === 'unsupported'
              ? 'Readable text is not available for this file type.'
              : ingestionStatus === 'failed'
              ? 'Readable text could not be extracted from this file.'
              : 'Readable text is still being prepared.'}
          </Text>
          <Text color="theme.textSecondary" fontSize="sm">
            The original file is still available from the actions above.
          </Text>
        </Box>
      ) : (
        <Box
          maxW="860px"
          fontSize="md"
          lineHeight="1.85"
          color="theme.text"
          css={{
            '& p + p': { marginTop: '1.15em' },
            '& ul, & ol': { paddingLeft: '1.5rem', marginTop: '1rem' },
            '& li + li': { marginTop: '0.35rem' },
            '& h1, & h2, & h3': { marginTop: '1.5rem', marginBottom: '0.75rem' },
            '& blockquote': {
              borderLeft: '3px solid var(--chakra-colors-border-muted, #d7d7d7)',
              paddingLeft: '1rem',
              color: 'inherit',
              opacity: 0.9,
            },
            '& code': {
              background: 'rgba(127,127,127,0.08)',
              padding: '0.1rem 0.3rem',
              borderRadius: '4px',
            },
            '& pre': {
              background: 'rgba(127,127,127,0.08)',
              padding: '1rem',
              borderRadius: '8px',
              overflowX: 'auto',
            },
          }}
        >
          {markdownLike ? (
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
          ) : (
            <>
              {wordDoc && (
                <Text mb={6} color="theme.textSecondary" fontStyle="italic">
                  This inline view is showing extracted readable text from the uploaded file.
                </Text>
              )}
              <Text whiteSpace="pre-wrap">{text}</Text>
            </>
          )}
        </Box>
      )}
    </VStack>
  );
}

function WritingPieceReader({
  pieceSlug,
  groupSlug,
  onBack,
}: {
  pieceSlug: string;
  groupSlug?: string;
  onBack: () => void;
}) {
  const { piece, isLoading, error } = useWritingPiece(pieceSlug);

  return (
    <VStack align="stretch" gap={0}>
      <Box pb={5}>
        <HStack justify="space-between" align="center" flexWrap="wrap" gap={3}>
          <Button
            variant="ghost"
            size="sm"
            onClick={onBack}
            color="theme.textSecondary"
            px={0}
            _hover={{ color: 'theme.text' }}
          >
            <IconArrowLeft size={14} />
            <Text ml={1} fontFamily="mono" fontSize="11px" letterSpacing="0.1em" textTransform="uppercase">
              Back to collection
            </Text>
          </Button>

          {groupSlug && pieceSlug && (
            <Box asChild>
              <Link href={`/groups/${groupSlug}/writing/${pieceSlug}`}>
                <Button
                  variant="ghost"
                  size="sm"
                  color="theme.textSecondary"
                  _hover={{ color: 'theme.text' }}
                >
                  <IconExternalLink size={14} />
                  <Text ml={1}>Open full page</Text>
                </Button>
              </Link>
            </Box>
          )}
        </HStack>
      </Box>

      {isLoading ? (
        <Box py={16} textAlign="center">
          <Spinner size="lg" color="theme.accent" />
          <Text mt={4} color="theme.textSecondary">Loading writing…</Text>
        </Box>
      ) : error || !piece ? (
        <Box py={12}>
          <Text color="red.500" mb={3}>This writing piece could not be loaded.</Text>
          {error?.message && (
            <Text color="theme.textSecondary" fontSize="sm">{error.message}</Text>
          )}
        </Box>
      ) : (
        <>
          <Box pb={6} mb={6} borderBottom="1px solid" borderColor="theme.border">
            <Text fontFamily="heading" fontSize={{ base: '2xl', md: '3xl' }} lineHeight="1.1" letterSpacing="-0.02em" color="theme.text" mb={3}>
              {piece.title}
            </Text>
            {piece.excerpt && (
              <Text fontFamily="serifBody" fontSize={{ base: 'md', md: 'lg' }} fontStyle="italic" color="theme.textSecondary" maxW="760px">
                {piece.excerpt}
              </Text>
            )}
          </Box>

          <Box
            maxW="760px"
            px={{ base: 4, md: 6 }}
            py={4}
            fontSize="md"
            lineHeight="1.85"
            css={{
              '& p + p': { marginTop: '1.25em' },
            }}
          >
            <TipTapRenderer content={piece.body_json as TipTapDocument} />
          </Box>
        </>
      )}
    </VStack>
  );
}

interface CaptureDetail {
  capture_id: string;
  title: string;
  purpose: string;
  status: string;
  video_url?: string | null;
  transcript?: { id: string; raw_text: string; stackroom_ingested_at: string | null };
}

function VideoBlobPlayer({ videoUrl, transcriptId }: { videoUrl: string; transcriptId?: string }) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let objectUrl: string | null = null;
    axiosInstance
      .get(videoUrl, { responseType: 'blob' })
      .then((res) => {
        objectUrl = URL.createObjectURL(res.data);
        setBlobUrl(objectUrl);
      })
      .catch(() => setLoadError(true));
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [videoUrl]);

  if (loadError) return <Text fontSize="sm" color="red.500">Video unavailable.</Text>;
  if (!blobUrl) return (
    <HStack gap={2} py={6} justify="center" color="gray.500">
      <Spinner size="sm" />
      <Text fontSize="sm">Loading video…</Text>
    </HStack>
  );
  return (
    <Box borderRadius="md" overflow="hidden" bg="black">
      {/* eslint-disable-next-line jsx-a11y/media-has-caption -- The capture API supplies untimed text via the linked transcript panel, not a timed caption track. */}
      <video controls aria-details={transcriptId} style={{ width: '100%', maxHeight: '400px', display: 'block' }}>
        <source src={blobUrl} type="video/webm" />
        <source src={blobUrl} type="video/mp4" />
      </video>
    </Box>
  );
}

function MediaCaptureReader({ captureId, onBack }: { captureId: string; onBack: () => void }) {
  const [detail, setDetail] = useState<CaptureDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setIsLoading(true);
    axiosInstance
      .get(`/api/media-capture/${captureId}`)
      .then((r) => setDetail(r.data))
      .catch(() => setError('Could not load screencast.'))
      .finally(() => setIsLoading(false));
  }, [captureId]);

  return (
    <VStack align="stretch" gap={0}>
      <Box pb={5}>
        <Button
          variant="ghost"
          size="sm"
          onClick={onBack}
          color="theme.textSecondary"
          px={0}
          _hover={{ color: 'theme.text' }}
        >
          <IconArrowLeft size={14} />
          <Text ml={1} fontFamily="mono" fontSize="11px" letterSpacing="0.1em" textTransform="uppercase">
            Back to collection
          </Text>
        </Button>
      </Box>

      {isLoading ? (
        <Box py={16} textAlign="center">
          <Spinner size="lg" color="theme.accent" />
          <Text mt={4} color="theme.textSecondary">Loading screencast…</Text>
        </Box>
      ) : error || !detail ? (
        <Box py={12}>
          <Text color="red.500">{error || 'Screencast could not be loaded.'}</Text>
        </Box>
      ) : (
        <VStack align="stretch" gap={5}>
          <Box pb={5} borderBottom="1px solid" borderColor="theme.border">
            <Text fontFamily="heading" fontSize={{ base: '2xl', md: '3xl' }} lineHeight="1.1" letterSpacing="-0.02em" color="theme.text" mb={2}>
              {detail.title || 'Untitled screencast'}
            </Text>
            <HStack gap={2} flexWrap="wrap">
              <Badge colorPalette="purple" variant="subtle">Screencast</Badge>
              {detail.status === 'ready' && (
                <Badge colorPalette="green" variant="subtle">Transcript ready</Badge>
              )}
            </HStack>
            {detail.purpose && (
              <Text mt={3} fontSize="md" color="theme.textSecondary">{detail.purpose}</Text>
            )}
          </Box>

          {detail.video_url && <VideoBlobPlayer videoUrl={detail.video_url} transcriptId={detail.transcript?.raw_text ? `reader-transcript-${captureId}` : undefined} />}

          {detail.transcript?.raw_text && (
            <Box id={`reader-transcript-${captureId}`} className="cir-transcript-text">
              <Text fontSize="xs" color="theme.textSecondary" mb={3} textTransform="uppercase" letterSpacing="0.08em">
                Transcript
              </Text>
              <Box
                bg="bg.subtle"
                borderRadius="md"
                p={5}
                maxH="60vh"
                overflowY="auto"
                fontSize="sm"
                lineHeight="1.85"
                whiteSpace="pre-wrap"
                color="theme.text"
              >
                {detail.transcript.raw_text}
              </Box>
              {detail.transcript.stackroom_ingested_at && (
                <HStack gap={1} mt={2} color="green.600">
                  <IconCheck size={13} />
                  <Text fontSize="xs">
                    Indexed {formatDistanceToNow(new Date(detail.transcript.stackroom_ingested_at), { addSuffix: true })}
                  </Text>
                </HStack>
              )}
            </Box>
          )}
        </VStack>
      )}
    </VStack>
  );
}

export function CollectionItemReader({
  item,
  onBack,
  groupSlug,
}: CollectionItemReaderProps) {
  if (item.content_type === 'writing_piece' && item.content?.slug) {
    return (
      <WritingPieceReader
        pieceSlug={item.content.slug}
        groupSlug={groupSlug}
        onBack={onBack}
      />
    );
  }

  if (!item.is_folder && (!item.content_type || item.content_type === 'source_file')) {
    return <SourceFileReader item={item} onBack={onBack} />;
  }

  if (item.content_type === 'media_capture') {
    return <MediaCaptureReader captureId={item.content.id} onBack={onBack} />;
  }

  return (
    <VStack align="stretch" gap={4}>
      <Button
        variant="ghost"
        size="sm"
        onClick={onBack}
        color="theme.textSecondary"
        px={0}
        alignSelf="flex-start"
        _hover={{ color: 'theme.text' }}
      >
        <IconArrowLeft size={14} />
        <Text ml={1} fontFamily="mono" fontSize="11px" letterSpacing="0.1em" textTransform="uppercase">
          Back to collection
        </Text>
      </Button>
      <Text color="theme.textSecondary">
        This collection item type does not have an inline reader yet.
      </Text>
    </VStack>
  );
}
