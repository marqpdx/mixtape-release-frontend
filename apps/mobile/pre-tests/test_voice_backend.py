"""Synthetic function tests: actual Core code, fake storage/ORM/queue, no Django boot.
Run: ../../../mixtape-release-core/env/bin/python pre-tests/test_voice_backend.py
These do not replace a database/broker/phone integration trial.
"""
import ast
from pathlib import Path
import sys
from types import ModuleType, SimpleNamespace as NS
import unittest
from unittest.mock import MagicMock, patch

CORE = Path(__file__).resolve().parents[4] / 'mixtape-release-core' / 'app'


def function(file, name, namespace):
    source = ast.parse((CORE / file).read_text())
    node = next(node for node in source.body if isinstance(node, ast.FunctionDef) and node.name == name)
    node.decorator_list = []
    exec(compile(ast.Module(body=[node], type_ignores=[]), str(CORE / file), 'exec'), namespace)
    return namespace[name]


def module(**members):
    mod = ModuleType('synthetic')
    mod.__dict__.update(members)
    return mod


class VoiceDeliveryTests(unittest.TestCase):
    def setup_transcription(self, *, encrypted=False, profile='standard', missing_audio=False):
        self.message = NS(message_type='voice', audio_iv='iv' if encrypted else '',
            conversation=NS(trust_profile=profile, slug='synthetic'),
            audio_file=None if missing_audio else NS(file_path='synthetic.m4a'),
            save=MagicMock(), transcript_text='')
        model = MagicMock()
        model.objects.select_related.return_value.get.return_value = self.message
        models = module(ChatMessage=model, TrustProfile=NS(STANDARD='standard'))
        self.modules = {'chat.models': models}
        self.emit = MagicMock()
        self.transcribe = MagicMock(return_value=NS(text=' Synthetic words ', backend='local', model_name='synthetic'))
        task = function('chat/tasks.py', 'transcribe_chat_message_task', {
            'logger': MagicMock(), 'transcribe_audio': self.transcribe,
            'timezone': NS(now=lambda: 'now'), '_emit_transcript_ready': self.emit,
        })
        return task

    def test_success_persists_transcript_then_broadcasts(self):
        task = self.setup_transcription()
        with patch.dict(sys.modules, self.modules):
            self.assertEqual(task(NS(), 'synthetic')['status'], 'ok')
        self.assertEqual(self.message.transcript_text, 'Synthetic words')
        self.assertEqual(self.message.transcript_status, 'done')
        self.message.save.assert_called_once()
        self.emit.assert_called_once_with(self.message)

    def test_encrypted_or_nonstandard_audio_never_reaches_transcription(self):
        for encrypted, profile in [(True, 'standard'), (False, 'private'), (False, 'ephemeral')]:
            task = self.setup_transcription(encrypted=encrypted, profile=profile)
            with patch.dict(sys.modules, self.modules):
                self.assertEqual(task(NS(), 'synthetic')['reason'], 'encrypted_audio')
            self.transcribe.assert_not_called()
            self.emit.assert_not_called()

    def test_retry_stays_pending_and_terminal_failure_broadcasts(self):
        for retries, expected in [(0, 'pending'), (3, 'failed')]:
            task = self.setup_transcription()
            self.transcribe.side_effect = RuntimeError('synthetic failure')
            retry = MagicMock(return_value=RuntimeError('retry'))
            with patch.dict(sys.modules, self.modules), self.assertRaises(RuntimeError):
                task(NS(request=NS(retries=retries), max_retries=3, retry=retry), 'synthetic')
            self.assertEqual(self.message.transcript_status, expected)
            self.assertEqual(self.emit.call_count, int(retries == 3))

    def test_missing_audio_broadcasts_failure(self):
        task = self.setup_transcription(missing_audio=True)
        with patch.dict(sys.modules, self.modules):
            self.assertEqual(task(NS(), 'synthetic')['reason'], 'missing_audio')
        self.assertEqual(self.message.transcript_status, 'failed')
        self.emit.assert_called_once()

    def test_voice_upload_queues_full_broadcast_only_after_commit(self):
        message = NS(id='synthetic-message')
        conversation = NS(slug='synthetic', title='Synthetic conversation', trust_profile='standard', participants=MagicMock())
        conversation.participants.values_list.return_value = ['sender', 'recipient']
        message_data = {'id': message.id, 'message_type': 'voice', 'audio_file_url': 'synthetic.m4a', 'transcript_status': 'pending'}
        callbacks = []
        broadcast, transcribe, storage, stored_model, chat_model, users = (MagicMock() for _ in range(6))
        chat_model.objects.create.return_value = message
        storage.save.return_value = 'chat/voice/synthetic.m4a'
        stored_model.objects.create.return_value = NS(id='synthetic-file')
        users.objects.filter.return_value.exclude.return_value = ['recipient']
        namespace = {
            'Conversation': object(), 'ChatMessage': chat_model, 'CustomUser': users,
            'get_object_or_404': lambda *args, **kwargs: conversation,
            'TrustProfile': NS(STANDARD='standard'), 'ConversationKeyBundle': MagicMock(),
            'MAX_VOICE_BYTES': 10 * 1024 * 1024, 'ALLOWED_AUDIO_MIMES': {'audio/m4a'},
            'status': NS(HTTP_201_CREATED=201, HTTP_400_BAD_REQUEST=400),
            'Response': lambda data, status: NS(data=data, status=status),
            'ChatMessageSerializer': lambda message: NS(data=message_data),
            'transaction': NS(on_commit=callbacks.append), 'logger': MagicMock(),
        }
        upload = function('chat/api/views.py', 'conversation_voice_upload', namespace)
        modules = {
            'django.core.files.storage': module(default_storage=storage),
            'files.models': module(StoredFile=stored_model),
            'chat.tasks': module(transcribe_chat_message_task=transcribe),
            'activity.producers_chat': module(on_new_chat_message=MagicMock()),
            'utils.chat.notify_socket_server': module(publish_voice_event=broadcast),
        }
        request = NS(user=NS(id='sender-id', pk='sender-id'), data={'duration': '3'},
            FILES={'audio': NS(name='synthetic.m4a', content_type='audio/m4a', size=100)})
        with patch.dict(sys.modules, modules):
            result = upload(request, 'synthetic')
        self.assertEqual(result.status, 201)
        broadcast.assert_not_called()
        transcribe.delay.assert_not_called()
        for callback in callbacks:
            callback()
        transcribe.delay.assert_called_once_with(message.id)
        event = broadcast.call_args.args[0]
        self.assertEqual(event['event'], 'voice_message_created')
        self.assertEqual(event['message'], message_data)
        self.assertEqual(event['participant_usernames'], ['sender', 'recipient'])


    def test_voice_and_transcript_celery_envelopes_reach_only_the_livewire_queue(self):
        # Real Celery routing/serialization over Kombu's in-memory transport.
        # No production settings, worker, sockets, environment files, or broker.
        from celery import Celery
        from kombu import Queue
        app = Celery('synthetic-voice', broker='memory://', set_as_current=False)
        default_q = 'synthetic_voice_delivery'
        voice_q = f'{default_q}_voice_events'
        app.conf.update(task_default_queue=default_q, task_protocol=2, task_serializer='json')
        source = ast.parse((CORE / 'mixtape/celery_app.py').read_text())
        config = [node for node in source.body if isinstance(node, ast.Assign)
            and any(isinstance(target, ast.Attribute) and target.attr in ('task_queues', 'task_routes')
                for target in node.targets)]
        exec(compile(ast.Module(body=config, type_ignores=[]), 'celery_queue_configuration', 'exec'),
            {'app': app, 'Queue': Queue, 'default_q': default_q})
        def synthetic_task(event):
            return event
        voice_task = app.task(name='utils.chat.notify_socket_server')(synthetic_task)
        transcript_task = app.task(name='chat.tasks.emit_transcript_ready_task')(synthetic_task)
        publish = function('utils/chat/notify_socket_server.py', 'publish_voice_event', {
            'notify_socket_server_task': voice_task, 'voice_event_q': voice_q,
        })
        emit = function('chat/tasks.py', '_emit_transcript_ready', {
            'emit_transcript_ready_task': transcript_task, 'voice_event_q': voice_q,
        })
        with app.connection_for_write() as connection:
            legacy = app.amqp.queues[default_q](connection)
            voice = app.amqp.queues[voice_q](connection)
            legacy.declare()
            voice.declare()
            publish({'event': 'voice_message_created', 'conversation_slug': 'synthetic'})
            emit(NS(conversation=NS(slug='synthetic'), id='voice-id',
                transcript_text='Synthetic words', transcript_status='done'))
            self.assertIsNone(legacy.get(no_ack=True), 'Worker queue must not steal voice events')
            first, second = voice.get(no_ack=True), voice.get(no_ack=True)
            self.assertIsNotNone(first)
            self.assertIsNotNone(second)
            self.assertEqual(first.payload[0][0]['event'], 'voice_message_created')
            self.assertEqual(second.payload[0][0]['event'], 'transcript_ready')
            self.assertEqual(second.payload[0][0]['transcript_status'], 'done')
            # The central route is also isolated, even without a per-call queue override.
            transcript_task.apply_async(args=[{'event': 'transcript_ready'}])
            self.assertIsNone(legacy.get(no_ack=True))
            self.assertEqual(voice.get(no_ack=True).payload[0][0]['event'], 'transcript_ready')
            voice.delete()
            legacy.delete()
        app.close()


if __name__ == '__main__':
    unittest.main()
