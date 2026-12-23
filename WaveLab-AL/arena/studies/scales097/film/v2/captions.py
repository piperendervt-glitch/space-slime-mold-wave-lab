"""Time the English sidecar subtitles to the edited narration in cut.py.

Run with python -B captions.py after the voice timing files are available.
Sentence and token offsets come from the source recordings. No audio or
previous edit is opened, rendered or modified here.
"""
import re

from cut import HOME, NAME, shots, FPS, PACE, total


# (shot, sentence) -> first spoken words of the next cue. Never count the
# displayed words after replacing a spoken number with digits.
NEXT_CUE = {
    'v5.3': 'on opposite sides',
    'n6.2': 'to divide',
    'v7.2': 'bending each',
    'n8.2': 'the sail must',
    'v10.1': 'neither sail',
    'n10.3': 'and even',
    'n12.1': 'replay and live',
    'n21.1': 'just six',
    'n15.2': 'the recorded commands',
    'n20.4': 'and our rule',
    'n18.1': 'doubling',
    'n19.3': 'a way to sense',
}

# Deliberate line breaks within a cue. Index b indicates the second cue.
BREAK_BEFORE = {
    'n1.1': 'or just',
    'n2.1': 'for artificial life',
    'n2.3': 'with 64',
    'v3.1': 'circling the Moon',
    'v3.2': 'our little sail',
    'v4.1': '2 kilometers ahead',
    'n3.3': 'and fall back',
    'n4.3': 'is the timing',
    'v5.2': 'and leaves',
    'v5.3': 'the Sun and the Moon',
    'n5.1': 'when those events',
    'n5.2': 'the sail may',
    'n6.1': 'with the previous',
    'n6.2b': 'between two sets',
    'n7.1': 'from the two trials',
    'n7.2': 'side A gets',
    'n7.3': 'the same side',
    'v8.2': 'the sail gets',
    'n8.2b': 'of the moving target',
    'n8.3': 'within 50',
    'v9.2': 'both tests',
    'v9.3': 'within 1 kilometer',
    'v10.1b': '78 meters',
    'n9.1': 'on these two',
    'n9.2': "we didn't use",
    'n10.1': 'that was 2',
    'n10.2': 'make three',
    'n10.3': 'the same velocity',
    'n11.2': 'from the original',
    'n11.3': 'from fresh',
    'n12.1b': 'trace exactly',
    'n13.2': 'in the direction',
    'n14.2': 'for the next',
    'n21.1b': 'than in the original',
    'n22.2': 'take a picture.',
    'n22.5': 'the green one stays.',
    'n15.2b': 'let the gap',
    'n16.3': 'relative to the target',
    'n20.4': 'was too large',
    'n17.1': 'in both directions',
    'n17.2': 'in these four',
    'n18.1b': 'exposed a problem',
    'n19.1': 'to an unexpected',
    'n19.2': 'for feedback',
    'n19.3b': 'and a working',
}

NUMBERS = {
    'ten grams': '10 grams',
    'sixty-four tiny': '64 tiny',
    'two kilometers': '2 kilometers',
    'twelve percent': '12%',
    'ninety-two percent': '92%',
    'ten orbits': '10 orbits',
    'ten of eighty orbits': '10 of 80 orbits',
    'one kilometer': '1 kilometer',
    'fifty millimeters': '50 millimeters',
    'seventy-eight meters': '78 meters',
    'forty orbits': '40 orbits',
    'one millimeter': '1 millimeter',
    'six milliseconds': '6 milliseconds',
    'nine hundred and twenty meters': '920 meters',
    'a hundred and five.': '105.',
    'a hundred and sixty orbits': '160 orbits',
}


def display(key, phrase):
    for spoken, printed in NUMBERS.items():
        phrase = phrase.replace(spoken, printed)
    if key in BREAK_BEFORE:
        at = phrase.index(' ' + BREAK_BEFORE[key])
        phrase = phrase[:at] + '\n' + phrase[at + 1:]
    assert 1 <= len(phrase.splitlines()) <= 2
    assert all(0 < len(line) <= 42 for line in phrase.splitlines()), (key, phrase)
    return phrase


def cues():
    for shot, entry in shots.items():
        for index, (relative, sentence) in enumerate(entry['speech'], 1):
            key = f'{shot}.{index}'
            text = sentence['text']
            onset = entry['start'] / FPS + relative
            end = onset + (sentence['end'] - sentence['start']) / PACE
            if key in NEXT_CUE:
                split = text.index(' ' + NEXT_CUE[key]) + 1
                tokens = [t for t in sentence['tokens'] if re.search(r'\w', t['word'])]
                assert len(text.split()) == len(tokens)
                token = tokens[len(text[:split].split())]
                assert text[split:].startswith(token['word']), (key, token)
                point = onset + (token['start'] - sentence['start']) / PACE
                yield onset, point, display(key, text[:split].rstrip())
                yield point, end, display(key + 'b', text[split:])
            else:
                yield onset, end, display(key, text)


def stamp(ms):
    return f'{ms//3600000:02}:{ms//60000%60:02}:{ms//1000%60:02},{ms%1000:03}'


def main():
    blocks = []
    previous = 0
    for i, (onset, end, text) in enumerate(cues(), 1):
        a, b = round(onset * 1000), round(end * 1000)
        assert previous <= a < b <= total * 1000 / FPS, (a, b, text)
        assert 1000 <= b - a <= 6500, (a, b, text)
        assert len(text) * 1000 / (b - a) <= 20, (a, b, text)
        blocks.append(f'{i}\n{stamp(a)} --> {stamp(b)}\n{text}')
        previous = b
    path = HOME / (NAME + '.srt')
    path.write_text('\n\n'.join(blocks) + '\n', encoding='utf-8')
    print(f'{path.name} | {len(blocks)} cues | last out {stamp(previous)}')


if __name__ == '__main__':
    main()
