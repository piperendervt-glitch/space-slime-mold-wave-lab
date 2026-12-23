from scenes import *
if __name__=='__main__':
    r=Render()
    sheet=Image.new('RGB',(3*544,4*306))
    for i in range(12):
        u=[.88,.84,.72,.86,.78,.73,.68,.84,.91,.72,.8,.44][i]
        shot(r,i+1,i*8+u*8,u)
        fr=Image.frombytes('RGBA',(W,H),r.read()).transpose(Image.Transpose.FLIP_TOP_BOTTOM).convert('RGB')
        fr.resize((1152,648),Image.Resampling.LANCZOS).save(WORK/('scene%02d.jpg'%(i+1)),quality=93)
        sheet.paste(fr.resize((544,306),Image.Resampling.LANCZOS),(i%3*544,i//3*306))
    sheet.save(WORK/'board.jpg',quality=94)
    r.close()
