# -*- coding: utf-8 -*-
"""Tests for agent chat session APIs."""

import asyncio
import unittest
from unittest.mock import patch

from api.v1.endpoints import agent


class AgentChatApiTestCase(unittest.TestCase):
    def test_delete_chat_session_clears_memory_and_database(self) -> None:
        db = unittest.mock.Mock()
        db.delete_conversation_session.return_value = 3

        with patch("src.storage.get_db", return_value=db), patch(
            "src.agent.conversation.conversation_manager.clear"
        ) as clear_memory:
            payload = asyncio.run(agent.delete_chat_session("session-123"))

        clear_memory.assert_called_once_with("session-123")
        db.delete_conversation_session.assert_called_once_with("session-123")
        self.assertEqual(payload, {"deleted": 3})


if __name__ == "__main__":
    unittest.main()
