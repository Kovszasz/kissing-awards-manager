import unittest
from functions.domain import rankings, repair_text


class DomainTest(unittest.TestCase):
    def test_names(self):
        name = 'Árvíztűrő tükörfúrógép'
        self.assertEqual(repair_text(name), name)
        self.assertEqual(repair_text(name.encode().decode('latin1') + ' 😊'), name + ' 😊')

    def test_awards(self):
        messages = [dict(id='1', sender='Ági', timestamp=1735686217412, reactions=['Éva'], labels=['khh'])]
        images = [dict(id='1-0', messageId='1', guests=[dict(name='Ági'), dict(name='Éva', is_kissing=True)], labels=['khh'])]
        result = rankings(messages, images)
        self.assertEqual(result['personal']['Ági']['labels']['khh'], 1)
        self.assertEqual(result['personal']['Éva']['asGuest'], 1)
        self.assertEqual(result['personal']['Éva']['memberKissingSuccess'], 1)
        self.assertEqual(result['months'], {'2025-01': 1})
        self.assertEqual(result['pairs'][0]['count'], 1)
