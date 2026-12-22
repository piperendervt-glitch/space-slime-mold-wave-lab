"""Single frequency full 3D time-domain Maxwell solver. Windows + NVIDIA GPU.
NVRTC loader from LunaCoupler. Run external.py
Requires numpy, torch with CUDA and its nvrtc*.dll. No installed compiler needed.
"""
from pathlib import Path
import math, time, argparse, ctypes as C, os, json
import numpy as np
import torch

HERE=Path(__file__).resolve().parent

def check(r):
    if r: raise RuntimeError('CUDA/NVRTC code '+str(r))
def compile_kernels(dims):
    if not torch.cuda.is_available(): raise RuntimeError("A CUDA-enabled PyTorch build and an NVIDIA GPU are required.")
    torch.cuda.init()
    torch.zeros(1, device='cuda')
    tdir=Path(torch.__file__).parent/'lib'
    libs=[x for x in tdir.glob('nvrtc64*.dll') if '.alt.' not in x.name]
    if not libs: raise FileNotFoundError('nvrtc64 DLL missing from '+str(tdir))
    loader=os.add_dll_directory(str(tdir))
    nv=C.CDLL(str(libs[0])); cu=C.WinDLL('nvcuda.dll')
    source=(HERE/'yee.cu').read_text(encoding='utf-8')
    for key,value in dims.items(): source=source.replace('@{'+key+'}',str(value))
    prog=C.c_void_p()
    check(nv.nvrtcCreateProgram(C.byref(prog),source.encode(),b'yee.cu',0,None,None))
    arch='--gpu-architecture=compute_%d%d'%torch.cuda.get_device_capability()
    opts=(C.c_char_p*2)(arch.encode(),b'--std=c++14')
    res=nv.nvrtcCompileProgram(prog,2,opts)
    size=C.c_size_t()
    if res:
        nv.nvrtcGetProgramLogSize(prog,C.byref(size))
        out=C.create_string_buffer(size.value)
        nv.nvrtcGetProgramLog(prog,out);raise RuntimeError(out.value.decode())
    check(nv.nvrtcGetPTXSize(prog,C.byref(size)))
    ptx=C.create_string_buffer(size.value)
    check(nv.nvrtcGetPTX(prog,ptx));check(nv.nvrtcDestroyProgram(C.byref(prog)))
    module=C.c_void_p()
    check(cu.cuModuleLoadData(C.byref(module),ptx))
    stream=C.c_void_p(torch.cuda.current_stream().cuda_stream)
    def bind(name,args,b,c,*floats):
        func=C.c_void_p()
        check(cu.cuModuleGetFunction(C.byref(func),module,name.encode()))
        params=[C.c_void_p(t.data_ptr()) for t in args]+list(floats)
        ptrs=(C.c_void_p*len(params))(*[C.addressof(v) for v in params])
        def launch():
            _keep=(args,params,loader,ptx)
            check(cu.cuLaunchKernel(func,(dims['NX']+127)//128,b,c,128,1,1,0,stream,ptrs,None))
        return launch
    return bind,lambda:check(cu.cuModuleUnload(module))

