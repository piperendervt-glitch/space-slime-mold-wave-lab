"""Train a fresh lineage without overwriting the reference run or installed viewer."""
import argparse, json
from pathlib import Path
import train
from build import build

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--seed',type=int,default=train.SEED)
    parser.add_argument('--out',type=Path,required=True,help='new folder for training data and offline HTML')
    args=parser.parse_args()
    if args.seed<0:
        parser.error('Use a nonnegative seed')
    folder=args.out.resolve()
    if folder.exists():
        parser.error('Output path already exists. Use a new directory.')
    folder.mkdir(parents=True)
    train.SEED=args.seed
    train.experiment(folder)
    build(folder/'results.json',folder/'LUNA60-Nursery.html')
    stages=json.loads((folder/'results.json').read_text(encoding='utf8'))['stages']
    print('Seed',args.seed,'immediate passes',sum(s['passed'] for s in stages),
          'last design passes',sum(stages[-1]['retest']))
    print(folder/'LUNA60-Nursery.html')

if __name__=='__main__':
    main()
