import unittest

from domain import operations


class TestOperationGroups(unittest.TestCase):
    def test_まとまりは画面のサイドバーに出す5つが決めた順に並ぶ(self):
        # Act
        labels = list(operations.OPERATION_GROUPS.values())

        # Assert
        self.assertEqual(labels, ["切る・つなぐ", "見た目・形式", "音声", "画像に書き出す", "情報"])

    def test_exit以外の操作はすべてどれか1つのまとまりに入る(self):
        # Arrange
        expected = [operation for operation in operations.OPERATION_LABELS if operation != operations.EXIT]

        # Act
        grouped = list(operations.OPERATION_GROUP_OF)

        # Assert
        self.assertCountEqual(grouped, expected)

    def test_操作のまとまりはすべて定義済みのまとまりを指す(self):
        # Act
        unknown = set(operations.OPERATION_GROUP_OF.values()) - set(operations.OPERATION_GROUPS)

        # Assert
        self.assertEqual(unknown, set())

    def test_trimとconcatとsplitは切る・つなぐに入る(self):
        # Act / Assert
        self.assertEqual(operations.OPERATION_GROUP_OF[operations.TRIM], operations.GROUP_CUT_JOIN)
        self.assertEqual(operations.OPERATION_GROUP_OF[operations.CONCAT], operations.GROUP_CUT_JOIN)
        self.assertEqual(operations.OPERATION_GROUP_OF[operations.SPLIT], operations.GROUP_CUT_JOIN)

    def test_audio_mixは音声に入る(self):
        self.assertEqual(operations.OPERATION_GROUP_OF[operations.AUDIO_MIX], operations.GROUP_AUDIO)
