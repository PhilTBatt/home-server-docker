Address: https://selfhostblog.example/quillmoor-photos-small-server
Title: Quillmoor Photos on a small server: turn machine learning off!
Published: 14 July 2026

I love Quillmoor Photos. It's the best self-hosted photo library around. But if you're running it on a small home server, there's one setting you need to change on day one.

Quillmoor's machine learning (face recognition and smart search) needs 6 GB of RAM. If your server has less than 16 GB, turn it off, or it will eat your memory and everything else on the box will slow to a crawl.

I found this out the hard way. My little server started swapping the night I imported my library, and my other containers kept restarting. I turned machine learning off in the admin settings and haven't had a problem since.

You lose face grouping and "search for beach" style searches, but honestly, I browse by date most of the time anyway.

How to turn it off
1. Go to Administration > Settings > Machine Learning.
2. Untick "Enable machine learning".
3. Stop the quillmoor-ml container in your compose file.

Other tips for small servers
- Put the thumbnails on an SSD if you can.
- Schedule the library scan for the middle of the night.
- Keep an eye on disk space: thumbnails add up.

My setup, for reference: 8 GB server, about 30,000 photos. I'd changed the smart-search model to the big one for better results before I hit the problem.
